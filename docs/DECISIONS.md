# Technical decisions — ERP

One entry per decision a reader would question. Format: what was chosen, what was rejected, why, and
what it costs. The code that carries each decision is named so the reader can check it.

## D-001 — The status numbers are a generated source file, never hand-typed

**Chosen.** CI runs the tests, the end-to-end suite, the load test and the restore drill, then
`scripts/status-report.mjs` writes `apps/api/src/modules/core/status.generated.ts` from their real
output, and CI commits that file back to `main`.
**Rejected.** A status page with the numbers in the HTML or in a JSON file edited by hand.
**Why.** A number a person can type drifts from the truth the first time it is inconvenient, and then
every other claim on the page is worth less.
**Cost.** CI needs `contents: write`, and each status commit is one more commit on `main`. The commit
message carries `[skip ci]` so the workflow does not re-run on itself; the Vercel deployment for that
commit still happens, which is the point — the deployed copy shows the numbers of the run that
produced it.

## D-002 — Money and quantities are `decimal` columns, never floats

**Chosen.** `decimal(14,2)` for money, `decimal(14,3)` for quantities, converted at the edge by the
`numeric` transformer (`src/common/transformers/numeric.transformer.ts`).
**Rejected.** `float`/`double` columns, or storing cents in integers.
**Why.** The accountant compares the trial balance to the cent. A float sum of a hundred invoice lines
does not land on the same figure as the invoice total, and the difference shows up as a mysterious
one-halat line at month end.
**Cost.** Rounding has to be deliberate: the invoice total is computed once from the rounded lines,
and the header discount is spread across the lines before tax, not after.

## D-003 — Posting an invoice is one transaction, and the row is locked

**Chosen.** `POST /api/invoices/:id/post` runs in `DataSource.transaction`: `SELECT … FOR UPDATE` on
the invoice, stock locked per product (`FOR UPDATE`, or TypeORM `pessimistic_write`), the movement
rows written, the journal entry written, the document number taken from `doc_sequences`, the activity
log written — all inside the same transaction.
**Rejected.** A posting endpoint that writes in several steps and repairs failures later; an
optimistic version check instead of a lock.
**Why.** Two requests posting the same invoice, or two invoices racing for the last unit, must produce
one posting and stock that never goes below zero. A lock is the simplest thing that actually holds.
**Cost.** Throughput on a single product is serialised for the length of the transaction, and a bug
that holds the lock too long shows up as latency rather than as a wrong number.

## D-004 — Multi-tenancy is a `company_id` filter in the API, not Postgres row-level security

**Chosen.** Every query is scoped by the `company_id` taken from the authenticated user's token, and
the four security tests read a record that belongs to another company and expect a refusal.
**Rejected.** RLS policies in the database, or a schema per company.
**Why.** One entry point (the API) is the only thing that touches the database, so the filter lives in
one layer and is visible in the code review; RLS would add a second place to get it wrong, and the
serverless entry reconnects per request with the same role.
**Cost.** A query that forgets the filter leaks across companies. The tests are the guard, not the
database, so a new endpoint needs its own scoping check.

## D-005 — Redis for the report cache, with an in-process fallback

**Chosen.** `ioredis` against `REDIS_URL`/`REDIS_HOST`; when neither is set, `MemoryCache` implements
the subset of the Redis API the app uses (`get`, `set`, `keys`, `del`).
**Rejected.** Requiring a Redis add-on on the free host, or dropping the cache entirely.
**Why.** The report endpoints are read-heavy and repeat within a session; a cache in front of them is
worth having. The hosted deployment has no Redis, and a missing cache should degrade, not crash.
**Cost.** On the hosted copy the cache is per instance, so two instances can answer from different
copies for the length of the TTL. The status page says `driver: memory` in `/api/health` so this is
visible rather than assumed.

## D-006 — Document numbers come from a counter table, not from `max(id)`

**Chosen.** `doc_sequences (company_id, kind, year, last_value)` is incremented inside the same
transaction as the document, and the seed writes the starting value for `CUST`, `SUP`, `SKU` and `INV`.
**Rejected.** `SELECT MAX(number) + 1`, or a Postgres sequence per company.
**Why.** A number taken outside the transaction is a number two requests can take at once; the counter
row is locked with the document, so the numbers are gapless per company per year and cannot repeat.
**Cost.** One extra row write per document, and a company's numbering cannot be changed without
touching that row.

## D-007 — The invoice PDF is rendered by headless Chrome

**Chosen.** `puppeteer-core` renders the invoice HTML to A4 (`apps/api/src/modules/invoices/invoice-pdf.ts`),
with `CHROME_PATH` pointing at the binary.
**Rejected.** A PDF library that lays out text itself.
**Why.** The invoice is Arabic and RTL with a right-aligned table; a library that does not shape Arabic
produces disconnected letters, which is worse than no PDF.
**Cost.** The PDF route needs a Chrome binary, so it works in the Docker image and only works on a
serverless host that provides one. The hosted copy does not promise it.

## D-008 — Error tracking is internal

**Chosen.** The browser posts uncaught errors to `POST /api/errors`; the row keeps message, stack, url,
user agent and request id; `GET /api/errors/summary` counts them for the status page.
**Rejected.** A third-party error service, which would need an account and a key the deployment does
not have.
**Why.** The request id already ties a user's screenshot to a log line; storing the error next to it
costs one table and no account.
**Cost.** No grouping, no alerting, no release tracking. The summary is a count, and someone has to
look at it.

## D-009 — Rate limits are configuration

**Chosen.** `THROTTLE_LIMIT` and `THROTTLE_TTL_MS` come from the environment (defaults 120 per 60 s);
`POST /api/auth/login` carries its own tighter `@Throttle({ default: { limit: 10, ttl: 60_000 } })`.
**Rejected.** A hard-coded constant.
**Why.** CI has to raise the limit to run the end-to-end suite against a live API, and the login route
has to stay tight in every environment. One number cannot do both.
**Cost.** A deployment that forgets to set the variables gets the default, which is generous for a
public demo and tight enough not to be a denial-of-service.

## D-010 — The audit log is a table the API can write but not edit

**Chosen.** `activity_logs` rows are written by the services on every create, update, post, cancel and
payment; `GET /api/activity-logs` reads them; there is no update or delete route, and a test asserts
that a normal user cannot read the log at all.
**Rejected.** Log lines in the application log only.
**Why.** "Who changed this invoice" is a question the shop asks about its own staff, and it has to be
answerable months later, after the log files have rotated.
**Cost.** One row per write, and the table grows with the business.

## Limits of the free tier

- **Staging.** The `staging` branch deploys as a second environment on its own database, separate
  from production's, so a change can be looked at before it reaches `main`; its earliest rows are
  dated 2026-12-20. `apps/web/public/axes.json` records it as `staging: verified`. What it does not
  carry is production's data: it holds its own demo seed, so its numbers are its own (96 out of 100
  over 435 records against production's 97 over 324, read on 2026-12-23). The cost is a second
  serverless deployment and a second database on the same free tier.
- **Backups.** The hosted database has no managed backup on the free plan. The story is
  `scripts/backup.sh` (a `pg_dump` kept for 14 days), `scripts/restore.sh`, and the drill in CI that
  dumps, restores into a scratch database and compares row counts table by table.
- **Cache.** `MemoryCache` on the hosted copy, as in D-005.
- **PDF.** Needs a Chrome binary, as in D-007.
