# ERP for a small trading company — case study

**Live.** https://erp-accounting-two.vercel.app · **Status page.** `/status` · **Code.** https://github.com/moamen-altanahy/erp-sales-purchasing-accounting

An ERP for a trading company that sells on credit and keeps its books in the same system that
issues the invoices: customers, suppliers, products, sales and purchase invoices, returns, stock
movements, payments, double-entry accounting and the financial statements, in Arabic RTL, for more
than one company, with roles that decide who may do what.

## The problem

A small trading company usually keeps three records that disagree: an invoice file, a stock
spreadsheet and an accountant's ledger. The disagreement is expensive in a specific way — stock is
sold that is not there, a customer goes over their credit limit without anyone noticing, and the
trial balance does not close at the end of the month, so someone spends two days finding the
difference by hand. Off-the-shelf ERP is priced and shaped for a company ten times the size.

## What it does

The invoice is the unit of work. Creating one reserves nothing; posting it is a single transaction
that deducts stock, writes the double-entry journal, assigns the document number and records the
activity — or none of that happens. Payments and returns adjust the invoice and the ledger together,
and the trial balance, balance sheet, profit and loss, cash flow, aging and stock valuation are
read from those entries rather than recomputed by hand.

Invariants the system protects, each with a test behind it:

- stock never goes negative, even when several invoices race for the last unit;
- an invoice cannot be posted twice, even when six requests arrive at once;
- every journal entry balances to the cent, and amounts are stored as numeric, never floats;
- a company can only ever see its own customers, invoices, accounts and backups.

## How it is built

NestJS and TypeORM over PostgreSQL, Redis for the report cache, React and Vite with Tailwind for the
Arabic RTL interface, Nginx in front, Docker Compose for the whole stack, and a serverless entry for
the hosted deployment. Money is stored in numeric columns and rounded once, at the edge of the
calculation. Row locks and a unique document sequence make the concurrency guarantees above hold
under load. Architecture and the decision record live in `docs/ARCHITECTURE.md` and
`docs/DECISIONS.md`.

## The hard parts

**A crash on the first request, found by this rebuild.** The response-time header was being set in
the response's `finish` handler, after the headers had already gone out. On Node 22 that throws
`ERR_HTTP_HEADERS_SENT`, and it throws inside an event handler, so it takes the whole process down.
The fix wraps `writeHead` and sets the header before the response starts; the header is still there,
and the process survives. It is now covered by an integration test that asserts the header exists on
every response.

**Overselling under concurrency.** Four invoices racing for the last unit must produce exactly one
posting and a stock of zero, never a negative number. The posting path takes a row lock on the
product inside the same transaction as the journal entry, and the end-to-end suite fires the race for
real and checks the outcome.

**Rounding that has to agree with the accountant.** A header discount has to be split across lines in
proportion, tax computed on the discounted base, and the sum of the lines has to equal the invoice
total to the cent. The end-to-end suite asserts the exact expected figures (subtotal 1000, discount
100, tax 126.00, total 1026.00 on the reference invoice) rather than a tolerance.

**Knowing whether it is healthy.** A health endpoint that only returns `{"status":"ok"}` is a
promise. This one queries the database and pings the cache on every call and answers 503 when either
fails, and the public status page shows the same measurement next to the numbers the pipeline
produced.

## Results, measured in CI

| Measure | Number | Where it comes from |
| --- | --- | --- |
| Unit and integration tests | 33 passing | jest, run 50279678731 |
| End-to-end tests | 92 passing, 0 failing | the suite against a live API with real Postgres and Redis |
| Coverage | 56.01% of statements (899/1605) | the coverage summary the run printed |
| Load | p50 10.7 ms · p95 26.1 ms · p99 30.5 ms at 300 requests, concurrency 15, 0 errors | the load test in the same run |
| Throughput | 1,119 requests/second on the health route | the same run |
| Backup | 155,502-byte dump, restored into a scratch database, row counts compared table by table | the restore drill in the same run |
| Security | permissions per route, per-IP rate limit with a tighter login limit, audit log of writes, security headers on every response | `docs/DECISIONS.md` |

Run: https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50279678731

## What is deliberately not there

- No managed database backups on the hosting tier: the backup story is a scheduled export plus the
  restore drill, which actually restores and compares row counts rather than claiming a backup.
- The rate limiter counts per warm instance on a serverless host, so the effective limit is per
  instance, not global. Written down in `docs/DECISIONS.md` instead of claimed as global.
- The e-invoice document follows the Egyptian Tax Authority structure but is not signed with the
  company's e-seal and not submitted to their portal: that needs the company's registered
  credentials, and the document says so in its own metadata.
- The seed data is generated and includes deliberately ugly cases (an empty company, a product with
  no stock, a product sold below cost, an overdue invoice, a cancelled invoice, a refused payment)
  so that a visitor can try to break it.

---

## النسخة العربية

نظام ERP لشركة تجارة صغيرة: عملاء وموردون وأصناف وفواتير بيع وشراء ومرتجعات وحركات مخزون وتحصيلات
ومحاسبة قيد مزدوج وقوائم مالية، بواجهة عربية من اليمين إلى اليسار، لأكثر من شركة، بصلاحيات تحدد من
يفعل ماذا.

**المشكلة.** ثلاث سجلات لا تتفق: ملف الفواتير، وشيت المخزون، ودفتر المحاسب. الثمن يظهر في صنف يُباع
وهو غير موجود، وعميل يتجاوز حد الائتمان دون تنبيه، وميزان مراجعة لا يُقفل آخر الشهر.

**الحل.** الفاتورة هي وحدة العمل: ترحيلها معاملة واحدة تخصم المخزون وتكتب القيد وتأخذ رقم المستند
وتسجل النشاط، أو لا يحدث أي منها. والقوائم المالية تُقرأ من هذه القيود لا تُحسب يدويًا.

**أصعب ثلاث نقاط.** انهيار العملية على أول طلب لأن ترويسة زمن الاستجابة كانت تُضبط بعد إرسال
الترويسات (أُصلح ويغطيه اختبار)، والبيع الزائد عند تزاحم فواتير على آخر قطعة (قفل صف داخل نفس
المعاملة، والاختبارات تُشعل التزاحم فعليًا)، وتقريب الخصم والضريبة بحيث يساوي مجموع السطور إجمالي
الفاتورة بالقرش.

**أرقام مقاسة في خط الإنتاج.** 33 اختبار وحدة وتكامل، و92 اختبار شامل ناجح، وتغطية 56.01% من
التعليمات، وزمن استجابة p95 يساوي 26.1 مللي ثانية على 300 طلب بتزامن 15 دون أخطاء، ونسخة احتياطية
بحجم 155,502 بايت استُعيدت فعلًا وقورنت صفوفها جدولًا بجدول.
