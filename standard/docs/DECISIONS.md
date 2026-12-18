# Technical decisions

One entry per decision that a reader would otherwise question. Keep the format: what we chose, what
we rejected, why, and what it costs.

## D-001 — Numbers on the status page are generated files, never hand-typed

**Chosen:** CI writes the test count, coverage, commit and run link into a generated file that the
app serves.
**Rejected:** a static page with numbers in the HTML.
**Why:** a number that a person can type can drift from the truth, and then every claim on the site
is worth less.
**Cost:** CI needs write permission to commit the file back.

## D-002 — Backups are proven by a restore drill

**Chosen:** `scripts/backup-restore-drill.*` dumps the database, restores it into a scratch database,
compares row counts table by table, then drops the scratch database. It runs in CI.
**Rejected:** claiming managed backups the host does not provide.
**Why:** a dump that has never been restored is not a backup.
**Cost:** the drill needs a Postgres with enough space for a second copy.

## D-003 — Staging is a second deployment, not a mock

**Chosen:** a `staging` branch deploys the same code to its own URL with its own data.
**Rejected:** pointing the "staging" link at production.
**Why:** the portfolio contract asks for a URL a stranger can open and a health endpoint that answers
without a login; production is where the demo data must stay clean.

## D-004 — Error tracking is internal

**Chosen:** the browser posts uncaught errors to the API, the row keeps message, stack, url and
request id, and the status page shows the 24-hour count.
**Rejected:** a third-party error service that needs an account and a paid tier.
**Why:** same information for this scale, no outside dependency, no data leaving the deployment.

## Limits of the free tier

- (example) Vercel serverless: the in-process rate limiter counts per instance, so the effective
  limit is per warm instance, not global. Documented here instead of claimed as a global limiter.
- (example) No managed Postgres backups on the free tier: the scheduled export plus the restore
  drill in CI is the backup story.
