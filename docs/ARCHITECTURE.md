# Architecture — ERP for a small trading company

**What it is.** An ERP for a trading company that sells on credit. Customers, suppliers, products,
sales invoices, purchase invoices, sales returns, stock movements, payments, double-entry accounting
and the financial statements live in one system, in an Arabic RTL interface, for more than one
company, with roles that decide who may do what. A stranger can open the live link, sign in with a
seeded demo account, post an invoice and watch the stock, the journal and the trial balance move
together.

**Live.** https://erp-accounting-two.vercel.app · **Health.** https://erp-accounting-two.vercel.app/api/health ·
**Status.** https://erp-accounting-two.vercel.app/api/status · **Swagger.** https://erp-accounting-two.vercel.app/docs ·
**Code.** https://github.com/moamen-altanahy/erp-sales-purchasing-accounting

## Components

| Layer | Technology | Why |
| --- | --- | --- |
| API | NestJS 10 on Node 22, TypeORM 0.3 | guards, dependency injection and DTO validation are the product here: permissions, throttling and request context are wired once and applied per route |
| Database | PostgreSQL 16 | the invariants are transactional (row locks, one journal per invoice, money in `decimal` columns) and Postgres is what enforces them |
| Cache | Redis 7 through `ioredis`; `MemoryCache` when `REDIS_URL` is unset | report reads repeat, so they are cached; the in-process fallback keeps the serverless deployment working without a Redis add-on |
| Frontend | React 18, Vite 5, Tailwind, TanStack Query, Recharts | an RTL-first single page app over the JSON API |
| Proxy | Nginx (Docker Compose) | one origin for the SPA and `/api` when the whole stack runs locally |
| Hosting | Vercel for the hosted app (`api/index.js` serverless entry); Docker Compose for the full stack | the hosted copy needs no server to babysit, the compose file is the reproducible one |

## Request path

1. Nginx, or Vercel's edge, hands the request to the API entry.
2. `requestContext` middleware (`src/common/middleware/request-context.middleware.ts`) runs first: it
   takes or mints one request id, sets the security headers (`X-Content-Type-Options`, `X-Frame-Options`,
   `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS in production), and
   wraps `writeHead` so `X-Response-Time-ms` is set before the headers go out.
3. The throttler guard applies the per-client budget: `THROTTLE_LIMIT` requests per `THROTTLE_TTL_MS`
   (defaults 120 per 60 s), and a tighter 10 per 60 s on `POST /api/auth/login`.
4. `JwtAuthGuard` reads the bearer token, then `PermissionsGuard` checks the `@RequirePermissions`
   code on the route against the user's role for that company.
5. Controller → service → one database transaction.
6. `TransformInterceptor` shapes the success body; `HttpExceptionFilter` shapes the failure body and
   keeps the request id in it.
7. One JSON log line per request: request id, method, path, status, milliseconds, ip.

## Data model

21 tables (`@Entity` in `apps/api/src/modules/**`):

| Table | Carries |
| --- | --- |
| `companies`, `users`, `roles` | tenancy and who may do what inside a company |
| `customers`, `suppliers`, `products` | the parties and the catalogue, with `credit_limit`, `reorder_level`, `tax_rate` |
| `invoices`, `invoice_items` | the sales document and its lines; status `draft`, `posted`, `partially_paid`, `paid`, `returned` or `cancelled`, derived from the money fields by `settledStatus` |
| `purchase_invoices`, `purchase_items` | purchases that bring stock in |
| `sales_returns`, `sales_return_items` | returns that put stock back and credit the invoice |
| `supplier_payments` | money paid out to suppliers |
| `inventory_movements` | every stock change with `quantity`, `unit_cost` and `balance_after` |
| `journal_entries`, `journal_lines` | the double-entry book behind every posted document |
| `payments` | money received against an invoice, and its cancellation |
| `accounts` | the chart of accounts the journal lines point at |
| `doc_sequences` | one counter per company per document kind, so numbers never repeat |
| `activity_logs` | who changed what, on which record, under which request id and ip |
| `error_events` | browser and server errors with the request id that produced them |

Invariants the schema and the services protect:

- stock never goes negative: the posting path locks the product row (`FOR UPDATE`, or TypeORM
  `pessimistic_write`) inside the same transaction that writes the movement;
- an invoice cannot be posted twice: `lockInvoice` takes `SELECT … FOR UPDATE` on the invoice row and
  the status transition is checked inside the lock;
- every journal entry balances: `journal_lines` carry debit and credit in `decimal(14,2)`, and
  `accounting.service.ts` throws `القيد غير متوازن` when the two sides disagree;
- money and quantities are `decimal` columns with the `numeric` transformer, never floats;
- a company sees only its own rows: every query is scoped by `company_id`, and four tests read
  another company's record and expect a refusal.

## Routes

The surface, as declared by the controllers (`apps/api/src/modules/**/*.controller.ts`):

- `auth`: `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password`
- `companies`: `GET /api/companies`, `GET /api/companies/current`, `GET /api/companies/:id`,
  `POST /api/companies`, `PATCH /api/companies/:id`, `PATCH /api/companies/:id/toggle`
- `customers`, `products`: `GET`, `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id` (plus
  `GET /api/products/low-stock`)
- `invoices`: `GET`, `GET /:id`, `POST`, `PATCH /:id`, `POST /:id/post`, `POST /:id/cancel`,
  `DELETE /:id`, `GET /:id/pdf`, `GET /:id/e-invoice`
- `payments`: `GET`, `POST`, `POST /:id/cancel`
- `inventory`: `GET /api/inventory/movements`, `GET /api/inventory/valuation`, `POST /api/inventory/adjust`
- `accounting`: `GET`/`POST /api/accounting/accounts`, `GET`/`POST /api/accounting/entries`,
  `POST /api/accounting/entries/:id/post`, `POST /api/accounting/entries/:id/void`,
  `GET /api/accounting/trial-balance`, `GET /api/accounting/ledger/:accountId`,
  `GET /api/accounting/balance-sheet`, `GET /api/accounting/cash-flow`
- `reports`: `GET /api/reports/dashboard`, `sales-summary`, `sales-by-product`, `sales-by-customer`,
  `profit-loss`, `customer-aging`
- `users`: `GET`, `POST /api/users`, `PATCH /api/users/:id`, `DELETE /api/users/:id`
- `activity-logs`: `GET /api/activity-logs`; `backup`: `GET /api/backup/export`
- operations: `GET /api/health`, `GET /api/status`, `POST /api/errors`, `GET /api/errors/summary`
- `demo`: `POST /api/demo/ping`, `POST /api/demo/note`, `GET /api/demo/audit`, `GET /api/demo/seed`,
  `POST /api/demo/boundary`, `POST /api/demo/duplicate` (the guided in-app demo; it writes only `demo.*`
  rows, never a business record, and the duplicate probe always rolls back)

## Where the numbers on the status page come from

`.github/workflows/ci.yml` runs, in this order: `npx tsc` (type check), `jest --coverage --json
--outputFile=test-results.json`, the API started against Postgres 16 and Redis 7 service containers,
`node tests/api.e2e.mjs`, `node scripts/load-test.mjs` (300 requests, concurrency 15, p95 budget
2000 ms) and `node scripts/backup-restore-drill.mjs`. `scripts/status-report.mjs` then reads the
coverage summary, the jest results, the load output, the drill output and the e2e log and writes
`apps/api/src/modules/core/status.generated.ts`. The page at `/api/status` serves that file; the file
is committed back by CI so the deployment that follows shows the numbers of the run that produced it.
No number on that page is typed by hand.

## Known limits

- Staging carries demo data, not production's. The `staging` branch deploys as a second environment
  on its own database (its first rows are dated 2026-12-20), which is what `apps/web/public/axes.json`
  records as `staging: verified`, and its figures therefore differ from the production ones quoted in
  the case study: 96 out of 100 over 435 records against 97 over 324 at the last check.
- On the hosted deployment the cache is `MemoryCache` (per instance) unless a `REDIS_URL` is provided.
- The hosted copy runs on Vercel's serverless functions, so the invoice PDF (headless Chrome through
  `puppeteer-core`) needs `CHROME_PATH` to point at a binary the function can run; the Docker image
  carries one, the hosted function does not promise it.
- The trial balance, balance sheet and cash flow are computed from `journal_lines` at read time with
  a cache in front, not from a materialised summary table.
