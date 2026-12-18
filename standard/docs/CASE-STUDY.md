# Case study: <project name>

Written for a reader who has ten minutes and wants to know whether this person can build something
that survives contact with real use. Numbers come from the status page of this deployment.

**Live.** <url> · **Status.** <url>/status · **Code.** <repo>

## The problem

Two or three sentences. Who has the problem, what it costs them today, and why the obvious
spreadsheet or off-the-shelf tool does not solve it.

## What was built

The smallest useful description of the system: the entities it manages, the one workflow that
matters most, and the invariant it protects (stock never negative, every entry balances, an invoice
cannot be paid twice).

## How it is put together

API, database, cache, frontend, hosting, in five lines. Point at `docs/ARCHITECTURE.md` for the
detail.

## The hard parts, and what was done about them

1. **<Challenge>.** What went wrong, what was tried, what the fix was, and how it is now covered by
   a test that would catch the regression.
2. **<Challenge>.** Same shape. Use the concurrency, money-rounding, permission and slow-query
   problems; those are the ones a reviewer recognises.

## Results, measured

| Measure | Number | Where it comes from |
| --- | --- | --- |
| Tests | <n> (unit, integration, end to end) | the CI run |
| Coverage | <n>% lines | the coverage report |
| p95 response time | <n> ms at <n> requests | the load test |
| Backup restore | <n> tables, all counts matched | the restore drill |
| Security | permissions per route, rate limit, audit log | `docs/DECISIONS.md` |

## What is deliberately not there

Honest limits: what the free tier does not provide, what was left out on purpose, and what the next
step would be with a budget. A reviewer trusts a list of limits more than a list of promises.
