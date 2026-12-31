# ERP: Sales, Purchasing and Accounting
**Live app:** <https://erp-accounting-two.vercel.app>


A working ERP for a small trading company: customers, suppliers, products, sales invoices, purchase
invoices, sales returns, stock movements, payments, double entry accounting, financial statements,
activity log, backups and an invoice PDF. Arabic UI (RTL), multi company, role based permissions.

**Stack:** NestJS + TypeORM + PostgreSQL, with Redis for the report cache where it is available (API), React + Vite + Tailwind (web), Nginx (proxy),
Docker Compose for the whole stack.

---

## 1. Quick start with Docker

```bash
cp .env.example .env          # then edit JWT_SECRET
docker compose up -d --build
```

Open <http://localhost:8080> (Nginx serves the web app and proxies `/api` to the API container).
API docs: <http://localhost:8080/docs>

First boot seeds two companies, 25 customers, 5 suppliers, 30 products each and a set of
invoices (`SEED_ON_BOOT=true`). The seed is idempotent: it writes a `seed_state` marker inside the same
transaction as the data, so a crash mid seed leaves nothing behind and the next boot starts clean.

### Seeded accounts

First boot creates one account per role (super admin, company manager, sales rep, accountant) on the
seeded companies, so a local run has something to sign in as. The seed sets their password in
`apps/api/src/seed/seed.ts`; it is meant for a machine you run yourself and is not repeated here. The
deployed demo does not use it: those accounts carry their own passwords, held outside this repository.
Change them before the system holds real data.

---

## 2. Running without Docker (development)

```bash
# 1. Postgres 16 must be reachable on localhost:5432, Redis 7 on 6379 (optional, see below)
#    DB defaults: user erp, password erp_pass, database erp_db (override with DB_* env vars)

# 2. API
cd apps/api
npm install
npm run build
SEED_ON_BOOT=true node dist/main.js        # http://localhost:3000

# 3. Web (proxies /api to localhost:3000)
cd apps/web
npm install
npm run dev                                # http://localhost:5173
```

Useful scripts: `npm run build` (type check + build), `node dist/seed/seed.js` (seed only),
`node tests/api.e2e.mjs` (end to end API tests, needs a running API).

---

## 2b. Analytics layer

A read-only analytics layer sits on top of the same database: data quality (30 checks with approved,
audited fixes), dashboards (sales, purchasing, profitability, inventory, customers, collections),
ABC / RFM / true margin / anomaly detection, and interpretable models (demand, stockout probability,
expected collections, late-payment probability) each measured against a baseline on a time-ordered
split.

- The screen is at `/analytics` (it opens on the sign-in screen with the read-only demo account already
  filled in, and its credential is printed on that screen), and it has its own tab for purchases and inventory, a sales
  forecast beside the demand and cash-flow forecasts, and an approve/reject control on every proposed
  data fix.
- Metric definitions, sources and model limits: [docs/ANALYTICS.md](docs/ANALYTICS.md), also served
  at `GET /api/analytics/catalog`.
- Nothing in this layer writes to an invoice, a journal entry or stock. Reads are gated by
  `reports.sales` / `inventory.read`, the financial statements by `reports.finance`, and approvals by
  `reports.approve`, so reading the finance screens never carries the right to change anything.
- An eighteen-month, documented test history (weekly seasonality, monthly season, trend, four
  deliberate outlier days, three payment profiles) loads with `SEED_ANALYTICS_HISTORY=true`. It is
  test data and says so.
- Measured on `main` at `0c74416` (CI run
  [51568089022](https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/51568089022),
  dispatched by hand on `main` rather than started by a push):
  122 Jest tests and 117 e2e assertions green, 239 recorded in total, line coverage 81.75% (77.14%
  before the branch), load test p95 34.1 ms on `/api/health` (300 requests, concurrency 15, 0 errors).
  p95 and the dump size move a little from run to run; the live figures are on `/status`. The restore
  drill of that run matched all ten tables; `pg_restore` also printed one warning it ignored, an
  unrecognised `transaction_timeout` parameter because the client is pg_dump 14 and the server is 17.
  It is in the run output and on `/status`, not written out of the record.
  The p95 is the health route, not the analytics routes. The analytics routes were measured
  separately on 23 December 2026, when staging served `bfbacec`: 20 authenticated requests each,
  p95 172 ms for purchases, 169 ms for the sales forecast, 176 ms for inventory, 231 ms for the
  overview and 185 ms for quality, from a client outside the function region, so they are an upper
  bound.

## 2c. Java reporting service (Spring Boot)

`services/reporting-java` is a read-only Spring Boot service over the same PostgreSQL database:
trial balance, sales summary and stock valuation, with its own tests (unit, controller, and
integration against the ERP's own schema and seed data) run in CI. Run it with
`docker compose up reporting` (port 8081) or `cd services/reporting-java && ./mvnw spring-boot:run`.
Details and the endpoint list: `services/reporting-java/README.md`.

## 3. What the system does

**Sales**
- Invoices with line discounts and an invoice level discount that is allocated to the lines, so each
  line's tax and total are recalculated (no rounding drift, all money is handled in cents).
- Post an invoice: stock is deducted, cost is snapshotted, the sales entry, the VAT entry and the COGS
  entry are written, all inside one database transaction with a row lock on the invoice.
- Collect a payment (cash, bank, card, cheque), partial payments, cancel a payment.
- Sales return against a posted invoice: credit note, stock back in, COGS reversed, invoice status
  becomes `returned` when everything is returned.
- Cancel an invoice: stock restored and the entries reversed (blocked while payments or returns exist).

**Purchasing**
- Suppliers, purchase invoices, post (stock in at moving average cost), supplier payments, cancel.

**Inventory**
- One service owns `products.stock_qty`. Every change writes an `inventory_movements` row with the
  balance after the move. The stock check runs under a row lock, so concurrent invoices can never
  oversell: the loser gets a clear error and its whole transaction rolls back.
- Opening stock is booked as a movement plus a journal entry (Dr Inventory / Cr Opening equity).
- Stock count adjustment (`+/-`) books the difference to an inventory adjustment account.
- Valuation report (quantity x cost) to reconcile against the inventory account.

**Accounting**
- Chart of accounts per company, journal entries (draft and posted), manual entries validated for
  balance and account ownership, void instead of delete.
- Automatic entries for invoice post, COGS, collections, purchases, supplier payments and returns.
- Trial balance, ledger, income statement, balance sheet, cash flow. Only posted (and reversed) entries
  are ever included, so a draft entry cannot move a report.
- Document numbers (invoice, journal, receipt, purchase, payment, return, customer code, SKU) come from
  an atomic sequence row, so parallel requests never get the same number.

**Platform**
- Multi company with hard isolation (every query is scoped by `company_id`; cross company access is 404).
- Roles and permissions per company, super admin only for company management.
- Redis cached dashboard and reports, invalidated on every write. The cache is optional: with no
  `REDIS_URL` the API uses an in-process cache, and on a serverless host that is the default, because
  a Redis client pointed at localhost there can never connect. `/api/health` names the driver it is
  actually using, so the claim is checkable rather than assumed.
- Activity log of every create, update, post, cancel and payment.
- Backup: JSON export per company (`GET /backup/export`, no password hashes) and SQL dumps via
  `scripts/backup.sh` / `scripts/restore.sh`.
- Invoice PDF (`GET /api/invoices/:id/pdf`) printed by headless Chrome, so Arabic and RTL are correct.
- Egyptian e-invoice JSON in the ETA structure (`GET /api/invoices/:id/e-invoice`). See limitations.

---

## 4. Tests

`tests/api.e2e.mjs` runs 92 assertions against a live API and a real database:

```bash
API=http://localhost:3000/api node tests/api.e2e.mjs
```

It covers authentication, permissions, company isolation, the invoice cycle (create, post, collect,
return, cancel), transactional rollback when stock is short, concurrency (parallel invoice creation,
the same invoice posted 6 times, 4 invoices racing for the last unit, parallel payments, unique
numbers), unposted entries never reaching reports, purchases, returns, balance sheet, cash flow,
activity log, backup export and the reports cache.

---

## 5. Documents

| Document | What it covers |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | the modules, the data model, the request flow, where the status numbers come from |
| [docs/DECISIONS.md](docs/DECISIONS.md) | every structural choice with the reason it was made |
| [docs/RUNBOOK.md](docs/RUNBOOK.md) | run it, seed it, deploy it, restore it, and what to do when health is red |
| [docs/CASE-STUDY.md](docs/CASE-STUDY.md) | the problem, the solution, the hard parts and the result |
| [docs/STANDARD.md](docs/STANDARD.md) | the production standard the other projects are held to |

The API reference is served by the deployment at `/docs`, and the production items with their
evidence are at `/status`. A guided demo that calls the real API is at `/demo`; it writes only demo
rows and never a business record.

## 6. Backups

```bash
./scripts/backup.sh                 # writes backups/erp-YYYYmmdd-HHMMSS.dump, keeps 14 days
./scripts/restore.sh backups/erp-20260101-030000.dump
```

`backup.sh` uses `docker compose exec db pg_dump` when the stack runs in Docker, otherwise a local
`pg_dump` with the `DB_*` environment variables. The API also exposes a JSON export per company.

A backup is only a backup once it has been restored, so CI runs the drill on every push:

```bash
node scripts/backup-restore-drill.mjs   # dump -> restore into a scratch db -> compare every table
```

It exits non-zero if any table differs, and the step is not piped, so its own exit code decides the
build. The status page reads that result.

---

## 7. Known limitations

- **Docker was not executed in the environment where this project was built** (no Docker binary
  available). The compose file, Dockerfiles and Nginx config are provided and reviewed, but the
  container path was not run. The API, web build, database and Redis were all verified directly.
- **Egyptian e-invoice**: the JSON document follows the ETA structure (documentType I, version 1.0) but
  it is **not signed** with the taxpayer e-seal and **not submitted** to the ETA portal. Both need the
  company's registered credentials and a live ETA connection.
- Purchase returns and cancelling a sales return are not implemented. Purchase invoices can be
  cancelled (when they have no payments).
- Single currency per company, no multi warehouse, no manufacturing.

---

## 8. ملخص بالعربية

- النظام جاهز للعمل: مبيعات، مشتريات، مرتجعات، مخزون، تحصيلات، محاسبة مزدوجة، تقارير، صلاحيات،
  نسخ احتياطي، فاتورة PDF.
- التشغيل: `cp .env.example .env` ثم `docker compose up -d --build` ثم افتح
  <http://localhost:8080>. الحسابات التجريبية تُنشأ عند أول تشغيل بكلمة مرور يضعها ملف الـseed نفسه للاستخدام المحلي، والنسخة المنشورة لها كلمات مرور خاصة بها محفوظة خارج المستودع.
- كل ترحيل فاتورة أو تحصيل أو مرتجع يتم داخل معاملة واحدة، ولا يمكن أن يصبح المخزون سالباً حتى مع
  الطلبات المتزامنة.
- التقارير (ميزان المراجعة، قائمة الدخل، المركز المالي، التدفقات النقدية) تعتمد على القيود المرحلة فقط.
- الفاتورة الإلكترونية المصرية تُصدَّر بهيكل مصلحة الضرائب لكنها غير موقعة وغير مرسلة.
- لم يتم تشغيل Docker في بيئة البناء، وتم التحقق من قاعدة البيانات و Redis وواجهة البرمجة مباشرة.

### Invoice PDF

`GET /api/invoices/:id/pdf` renders with headless Chrome (`CHROME_PATH`). The hosted serverless deployment has no Chrome,
so it is built with `VITE_ENABLE_PDF=false`, which hides the PDF button. Docker and VPS deployments keep it.
