# Architecture

**What it is.** One paragraph: who uses it, what problem it removes, what a stranger can try in two
minutes on the live link.

**Live.** <production URL> · **Staging.** <staging URL> · **Health.** `<staging>/health` ·
**Status.** `<production>/status` · **API docs.** `<production>/docs`

## Components

| Layer | Technology | Why |
| --- | --- | --- |
| API |  |  |
| Database |  |  |
| Cache |  |  |
| Frontend |  |  |
| Hosting |  |  |

## Request path

Browser → host → (proxy) → API → database. Add the one diagram or numbered list that shows where
authentication, permissions, rate limiting and logging sit in that path.

## Data model

The tables that carry the product, the ones that carry money, and the invariants that must never
break (for example: stock never goes negative, every journal entry balances, amounts are stored in
cents or as numeric, never floats).

## Where the numbers on the status page come from

| Number | Source |
| --- | --- |
| test count | `jest --json` / `pytest --junitxml` output, written by `scripts/status-report.*` |
| coverage | `coverage-summary.json` / `coverage.json` |
| last CI run | `GITHUB_RUN_ID` and `GITHUB_SHA` from the run that wrote the file |
| response time | measured on the live request to `/health` and by the load test |
| health | live check of the database and the cache on every call |

## Known limits

List what the free tier does not give: no managed backups, no persistent Redis, cold starts, no
background workers. Say what was done instead, and where the drill that proves it lives.
