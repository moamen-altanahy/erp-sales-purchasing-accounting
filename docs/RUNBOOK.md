# Runbook

What to do when something is wrong, and how to do the routine things without guessing.

## Run it locally

```bash
docker compose up -d                 # Postgres 16 and Redis 7
cd apps/api && npm ci && npm run start:dev
cd apps/web && npm ci && npm run dev # http://localhost:5173, proxies /api to 3000
```

Without Docker, any Postgres works: set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME`. Redis
is optional; without `REDIS_URL` the cache driver falls back to memory and `/api/health` says so.

Logins are in the README. All seeded accounts share the password `Admin@123`.

## Seed

The seed runs at boot when `SEED_ON_BOOT=true`. It is idempotent: two markers in `seed_state`
(`base_seed_v1`, `edge-cases-v1`) gate the two halves, each written inside the transaction it
describes. A failed seed rolls back whole and retries on the next boot.

To seed by hand:

```bash
cd apps/api && npm run build && SEED_ON_BOOT=true node dist/main.js   # then stop it
```

Every boot logs one line with the row count of all twelve tables it fills, and the same counts are
served at `GET /api/demo/seed`. If a count is zero, the seed did not finish: check the log for the
error before assuming the data is there.

To start over, drop the database and let it rebuild. There is no partial-reseed mode on purpose.

## Deploy

Deployment is a push. Nothing else.

| Change | Push to | What happens |
| --- | --- | --- |
| anything | `main` | CI runs, writes the numbers file, commits it back, Vercel deploys production |
| anything | `staging` | the `erp-staging` project builds the same code against the staging database |

```bash
git fetch && git rebase origin/main
npm --prefix apps/api run build && (cd apps/api && RUN_INTEGRATION=1 npx jest --coverage)
node tests/api.e2e.mjs          # needs a running API and a seeded database
git push origin main            # one push, not one per fix
```

Before pushing, run the full suite locally on the exact head. `STANDARD.md` section 8 says why.

The account allows a fixed number of deployments a day across every project. Batch work into one
push. Do not deploy to look at a change, and do not fire the deploy hook: a hook spends the same
allowance and is refused when it is gone.

## Environment variables

| Name | Where | What |
| --- | --- | --- |
| `DATABASE_URL` | both Vercel projects | the Neon connection string for that environment |
| `JWT_SECRET` | both | signing key; rotating it signs everyone out |
| `CACHE_DRIVER` | optional | `redis` or `memory` |
| `REDIS_URL` | optional | required when the driver is redis |
| `SEED_ON_BOOT` | both | `true` seeds on boot; safe because the seed is idempotent |
| `SEED_INVOICES` | optional | how many invoices the opening seed writes (default 40) |
| `THROTTLE_LIMIT` | optional | requests per minute per address; raise it for a load test |

Rotating `JWT_SECRET`: change it on the project, redeploy, then tell users to sign in again. Nothing
else depends on it.

Rotating the database password: rotate in Neon, update `DATABASE_URL` on both projects, redeploy.
The old connection keeps working until Neon drops it, so there is no downtime window to schedule.

## When `/api/health` is not ok

`/api/health` answers `{ status, checks: { db, cache } }`. Read the failing check:

- **db not ok** — the database is unreachable or the credentials changed. Check the Neon branch is
  not suspended, then check `DATABASE_URL` on the project. `/api/health` returns 503 in this state.
- **cache not ok** — only when `CACHE_DRIVER=redis`. The app still serves, but `/api/health` reports
  `degraded` with a 503, so any uptime monitor will page. Unset `REDIS_URL` and redeploy to fall back
  to the memory driver while you fix Redis.
- **the whole route 404s** — the deployment is not there. Check the project's latest deployment, not
  the code: a 404 on `/api/health` with a working repository means the build never ran.

The status page at `/status` also samples `/api/health` when it loads, so a stale numbers file cannot
hide a dead database.

## Restore from a backup

A backup counts only once it has been restored.

```bash
DATABASE_URL=postgres://... node scripts/backup-restore-drill.mjs
```

It dumps the database, restores into a scratch database, compares row counts table by table, drops the
scratch database, and exits non-zero if any table differs. The status page reads that exit status;
a drill that compared nothing is not counted as proof.

To restore into a real environment, from a dump:

```bash
pg_restore -d "$DATABASE_URL" --clean --no-owner backup.dump
```

Then run the drill against the restored database before pointing anything at it.

## When CI is red

Read the failing step, not the summary. Two steps are deliberately unforgiving:

- **End-to-end suite** — it runs against a live API in the job. A failure here is usually a real
  behaviour change, not flakiness.
- **Backup and restore drill** — its own exit code decides the build, and it is not piped, so a
  failed restore cannot ride a green build.

If the failing test compares a whole JSON payload, that is the pattern `STANDARD.md` section 8 warns
about: fix the assertion to name the fields it is about.

## The guided demo

`/demo` is public. It calls the real API and shows the raw answers. It writes only `demo.*` activity
rows and never a business record; the duplicate probe rolls back. If the demo misbehaves, the first
thing to check is the rate limit: `/api/demo/ping` allows five calls a minute per address.

## Reading the status page

Nine rows, one per production item. A row is green only when its own evidence exists; anything else
reads Pending with the reason. The numbers commit is shown next to the deployed commit: when they
differ, the page is one build behind the numbers, which is normal because the numbers are written at
the end of the run and deployed after it.
