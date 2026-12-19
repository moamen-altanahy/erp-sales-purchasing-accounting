# Architecture

What this system is made of, how a request travels through it, and where each number on the status
page comes from. Read this before changing anything structural.

## Shape

One repository, two deployables, one database:

```
apps/api   NestJS 10 · TypeORM · Postgres · Redis (optional, memory fallback)
apps/web   React 18 · Vite · Tailwind · TanStack Query
           built to static files, served by the API's own rewrites on Vercel
api/index.js  the serverless entry point: boots the Nest app once per instance
```

The web app is not a separate service. In production the Vercel project rewrites `/api/*` to the
function and `/status`, `/demo` and `/assets/*` to the built files, so the browser talks to one
origin and there is no CORS surface.

## Request flow

1. `requestContext` middleware opens an `AsyncLocalStorage` store for the request: request id, ip,
   path, method. Everything downstream can read it without passing arguments around.
2. `jsonOnly`, security headers and the body limit run next (`main.ts`).
3. `JwtAuthGuard` resolves the bearer token into a user; `PermissionsGuard` reads the
   `@RequirePermissions()` metadata on the handler and compares it to the user's role.
4. The service layer runs the work. Every write that touches money happens inside one transaction:
   invoice post, payment, stock movement, and the journal entry they produce.
5. `CoreService.log()` writes the activity row **inside that same transaction**, so a rolled-back
   action leaves no audit row and a committed one always has one. The row carries who, what, which
   record, when, the ip and the request id, all read from the request store.
6. `TransformInterceptor` wraps the answer in `{ success, data }`; `HttpExceptionFilter` turns any
   throw into `{ success: false, statusCode, message, requestId, path, timestamp }`.

## Data model

Sixteen entities under `apps/api/src/modules/*/*.entity.ts`. The ones that matter:

| Entity | Holds | Notes |
| --- | --- | --- |
| `Company` | the tenant | every other business row carries `companyId` |
| `User`, `Role` | people and their permission list | roles are per company, permissions are strings |
| `Customer`, `Supplier`, `Product` | the parties and the catalogue | unique `(companyId, code)` / `(companyId, sku)` |
| `Invoice`, `InvoiceItem` | the sale | statuses: draft, posted, paid, partially paid, cancelled |
| `Payment` | money received | cannot exceed what is still due |
| `JournalEntry`, `JournalLine` | the ledger | every post, payment, purchase and stock move writes here |
| `InventoryMovement` | stock in and out | the stock figure is derived from these, not stored twice |
| `ActivityLog` | the audit trail | written in the same transaction as the change it records |
| `ErrorEvent` | recorded server errors | read by the monitoring row |
| `DocSequence` | the per-company numbering | `(companyId, kind, year)` unique, so numbers never repeat |

Tenancy is enforced by the service layer: every query is filtered by the `companyId` on the
authenticated user, never by a value from the request body. The security tests prove this by having
one company try to read another company's record.

## Money and numbers

Amounts are `decimal(14,2)` in the database, converted to numbers by a TypeORM transformer at the
edge, and rounded once at the point of writing. Tax is a per-company rate (14% in the seed) applied
per line. The reports (trial balance, P&L, balance sheet, cash flow, aging, inventory valuation) all
read the ledger rather than recomputing from invoices, so they reconcile by construction.

## Where the status page's numbers come from

Nothing on `/status` is typed by hand:

```
jest --coverage --json  ─┐
tests/api.e2e.mjs       ─┼─> scripts/status-report.mjs ─> apps/api/src/modules/core/status.generated.ts
scripts/load-test.mjs   ─┤                                        │
scripts/backup-restore-drill.mjs ─┘                                v
                                                        GET /api/status -> status.html
```

`status-report.mjs` reads the runners' own output files, counts unit and integration tests from the
files they live in, and refuses to call the restore drill proven unless it compared tables and they
all matched. The page also makes a live call to `/api/health` when it loads, and a live latency
sample, so a stale file cannot hide a dead database.

The axes that are not produced by a runner (documentation, seed data, the video) live in
`apps/web/public/axes.json`, and each carries the URL of its evidence.

## The guided demo

`apps/api/src/modules/demo/*` is public on purpose and is the only unauthenticated write path in the
system. It writes exactly one kind of row (`action = 'demo.*'`), never a business record, and it
cannot read another company's activity: `/api/demo/audit` filters to the demo's own rows. The
duplicate probe runs in a transaction that is always rolled back. This is how a visitor can trigger a
real refusal without being able to damage real data.

## Background jobs

There are none. Everything runs on the request. The seed runs at boot when `SEED_ON_BOOT=true` and is
idempotent through the `seed_state` table, which makes it safe on a serverless instance that boots
many times.

## Deployment

| Environment | Project | Branch | Database |
| --- | --- | --- | --- |
| production | `erp-accounting` | `main` | Neon branch `production` |
| staging | `erp-staging` | `staging` | Neon branch `staging` (copy-on-write clone) |

Both are the same build. The only difference is the connection string in the environment. The CI
workflow writes the numbers file and commits it back to `main` with `[skip ci]`, so the deployed
build shows the run that produced it.
