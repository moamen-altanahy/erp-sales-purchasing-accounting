# Runbook — ERP

Everything an operator needs at 2 a.m., in the order they need it.

## 1. Check the service

```bash
curl -s https://erp-accounting-two.vercel.app/api/health | jq .
curl -s https://erp-accounting-two.vercel.app/api/status | jq '.tests, .coverage.lines, .load.p95Ms'
```

`/api/health` answers 200 with `checks.db.ok` and `checks.cache.ok`, or 503 when one of them is down.
`checks.cache.driver` says `redis` or `memory`, which is how you know which deployment you are looking
at. `/api/status` serves the numbers the last CI run wrote; `runUrl` in it links to that run.

## 2. Run it locally

The whole stack, as the README promises:

```bash
cp .env.example .env            # set JWT_SECRET to a long random string
docker compose up -d --build    # db (Postgres 16), redis (Redis 7), api, web, proxy
open http://localhost:8080      # the app; /api is proxied to the api container
```

First boot seeds two companies, 25 customers, 5 suppliers and 30 products each, and invoices when
`SEED_INVOICES` is set. It also creates one account per role (super admin, company manager, sales rep,
accountant); the seed sets their password in `apps/api/src/seed/seed.ts`, meant for a machine you run
yourself. The deployed demo does not use it: those accounts carry their own passwords, held outside the
repository. Change them before the system holds real data.

The API on its own:

```bash
cd apps/api && npm ci && npm run build && node dist/main.js   # listens on PORT, default 3000
```

## 3. Environment

| Variable | Meaning |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME` | Postgres connection (`.env.example` defaults are the compose ones) |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` | Redis; when unset the app uses `MemoryCache` |
| `JWT_SECRET`, `JWT_EXPIRES` | signing secret and token lifetime (`12h` default) |
| `DEFAULT_TAX_RATE` | 14 in the seed and in `.env.example` |
| `THROTTLE_LIMIT`, `THROTTLE_TTL_MS` | per-client request budget; CI raises the limit |
| `SEED_ON_BOOT`, `SEED_INVOICES` | seed on first boot, and how many invoices per company |
| `CHROME_PATH` | Chrome binary used by the invoice PDF route |
| `APP_VERSION`, `GIT_COMMIT` | reported by `/api/health` |

## 4. Tests, the way CI runs them

```bash
cd apps/api
npx tsc -p tsconfig.json                                   # type check
RUN_INTEGRATION=1 npx jest --coverage --json --outputFile=test-results.json
node dist/main.js &                                        # then wait for /api/health
node tests/api.e2e.mjs                                     # 260 lines of end-to-end checks
node scripts/load-test.mjs                                 # LOAD_REQUESTS=300, LOAD_CONCURRENCY=15
node scripts/backup-restore-drill.mjs                      # dump, restore, compare, drop
```

The CI job runs these against Postgres 16 and Redis 7 service containers, then
`scripts/status-report.mjs` writes `apps/api/src/modules/core/status.generated.ts` and commits it back.
`make test` runs the end-to-end suite against a running stack.

## 5. Deploy

- **Hosted:** push to `main`. GitHub Actions runs the pipeline; Vercel builds the same commit. The
  status file is committed by CI after the pipeline passes, and the deployment that follows carries
  those numbers. `staging` builds too, as a second deployment on its own database, separate from
  production's, and its `/api/health` names the commit it was built from (see `docs/DECISIONS.md`).
- **Compose:** `make up`, `make down`, `make reset` (drops the volumes and reseeds), `make logs`,
  `make seed`, `make psql`.

## 6. Rollback

Revert the offending commit on `main` and push. Vercel redeploys the previous commit; the status file
follows the code, so the page never describes a version that is not serving. On Compose, check out the
previous tag and `make up` again; the database keeps its data, so a rollback that depends on a schema
change needs the matching migration, and this project has no destructive migration to undo.

## 7. Backup and restore

```bash
./scripts/backup.sh                       # pg_dump -Fc into ./backups, keeps 14 days
./scripts/restore.sh backups/erp-<stamp>.dump   # asks for YES, then overwrites the database
node scripts/backup-restore-drill.mjs     # the rehearsal: dump → scratch database → compare → drop
```

The drill prints `tablesCompared` and `tablesMatched`; CI fails the build when they differ, and the
numbers on `/api/status` (`drill.ok`) come from that run.

## 8. Seed

`SEED_ON_BOOT=true` seeds on the first boot only: a `seed_state` marker is written in the same
transaction as the data, so a crash mid-seed leaves nothing behind and the next boot starts clean.
`make seed` (or `npm run seed` in `apps/api`) re-runs it against a running stack.
`src/seed/edge-cases.ts` adds the ugly cases the demo walks through: an empty company, a product with
no stock, an overdue invoice, a refused payment.

On the hosted deployment the seed is called from `api/index.js`, not from `bootstrap()`: the serverless
entry builds the app itself with `createApp()` + `app.init()` and never runs `bootstrap()`, so a seed
that lived only there would never run on Vercel. Both entries call the same exported
`seedIfRequested(app)`, guarded by `SEED_ON_BOOT`, and the function's `maxDuration` is 60 seconds so a
first boot against a remote database has room to finish.

To check the seed from outside, without a log: `GET /api/demo/seed` returns the row count of every
table it fills plus the `seed_state` markers. A table reads `"missing"` when the schema is not there,
and `seedMarkers: null` means the seed was never entered at all - which is a different fault from a
seed that ran and rolled back.

## 9. When something looks wrong

1. `curl -s <base>/api/health | jq .` — 503 means a dependency; the body names which one and how long
   it took.
2. `<base>/api/status` — the numbers of the last green run, with the run link.
3. Take the request id from the response header `X-Request-ID` (it is in every error body too) and
   grep the logs for it: the access line and the error line carry the same id.
4. `curl -s <base>/api/errors/summary` — client-side errors in the last 24 hours with their request ids.
5. `curl -s <base>/api/activity-logs` (as an admin) — who wrote what, when.

| Symptom | Likely cause | What to do |
| --- | --- | --- |
| 401 on every call | token expired (`JWT_EXPIRES`, 12 h) | sign in again |
| 403 on one endpoint | the role lacks the permission code | check the role in `users`/`roles`; `PERMISSIONS` lists the codes |
| 429 | throttler: 120/min per client, 10/min on login | raise `THROTTLE_LIMIT` only for a test run |
| `الفاتورة غير موجودة` | wrong id, or the invoice belongs to another company | check `company_id` on the token |
| `القيد غير متوازن` | a journal entry whose debits and credits differ | the caller built the entry wrong; the service refused it |
| Stock went negative | should be impossible: the post path locks the product row | capture the request id and the invoice; treat as a bug |
| PDF route 500 | no Chrome binary on the host | set `CHROME_PATH`, or use the Docker image |

## After every production deploy: warm the trial session

The trial template company is built lazily by the first visitor's request and takes about thirty
seconds; every session after it is a copy that answers in one to three. The deploy takes that hit
so a visitor never does: `scripts/smoke.mjs` posts to `/api/demo/session` on the deployment_status
event and fails if the answer is slower than its budget, which is what tells you the copy path is
being used and the template exists.
