# Runbook

Everything an operator needs at 2 a.m., in the order they need it.

## Check the service

```bash
curl -s <production>/health | jq .          # 200 and every check ok
curl -s <production>/status | jq '.live'    # the same numbers the page shows
```

## Run it locally

```bash
cp .env.example .env
<install command>
<start command>
<test command>
```

## Run the tests the way CI does

```bash
<test command with coverage>
<e2e command against the running app>
node scripts/load-test.mjs
node scripts/backup-restore-drill.mjs
```

## Deploy

- `main` deploys to production; `staging` deploys to the staging URL.
- The deploy step runs only after the test job passes.
- After a deploy, check `/health` and `/status` on the new URL before telling anyone it is live.

## Backup and restore

```bash
# export
pg_dump "$DATABASE_URL" -Fc -f backup-$(date +%F).dump
# restore into a scratch database and compare counts
node scripts/backup-restore-drill.mjs
# restore over the live database (only after the drill passed)
pg_restore --clean --no-owner -d "$DATABASE_URL" backup-YYYY-MM-DD.dump
```

## When something is wrong

| Symptom | First check | Then |
| --- | --- | --- |
| `/health` returns 503 | the `checks` object: which dependency failed | database reachable? connection limit reached? |
| status page shows old numbers | the last CI run on `main` | did the status commit land? re-run the workflow |
| 429 on normal use | `RATE_LIMIT` in the environment | raise it, or narrow the route's own limit |
| slow responses | the load test's p95 and the access log's `ms` | missing index, or cold start on a serverless host |

## Access and secrets

List where each secret lives (host environment, GitHub secrets), never the value. Note who can
rotate it.
