# Case study: an ERP for a small trading company

**Live.** https://erp-accounting-two.vercel.app · **Status.** https://erp-accounting-two.vercel.app/api/status ·
**API docs.** https://erp-accounting-two.vercel.app/docs · **Code.** https://github.com/moamen-altanahy/erp-sales-purchasing-accounting

Written for a reader who has ten minutes. Every number below comes from the CI run recorded in
`apps/api/src/modules/core/status.generated.ts` (run 50377004512, 18 December 2026); the live
`/api/status` page shows the latest run.

## The problem

A small trading company usually keeps three records that disagree: an invoice file, a stock
spreadsheet and an accountant's ledger. The disagreement is expensive in a specific way — stock is
sold that is not there, a customer goes over their credit limit and nobody notices, and the trial
balance does not close at month end, so someone spends two days finding the difference by hand.
Off-the-shelf ERP is priced and shaped for a company ten times the size.

## What it does

The invoice is the unit of work. Creating one reserves nothing; posting it is one transaction that
deducts stock, writes the double-entry journal, takes the document number and records the activity —
or none of that happens. Payments and returns adjust the invoice and the ledger together, and the
trial balance, balance sheet, profit and loss, cash flow, aging and stock valuation are read from
those entries instead of being recomputed by hand. It runs in Arabic RTL, for more than one company,
with roles that decide who may post, who may only read, and who may not see the audit log.

## How it is put together

NestJS 10 on Node 22 over PostgreSQL 16, TypeORM, Redis (with an in-process fallback), React 18 and
Vite with Tailwind for the RTL interface, Nginx in front, Docker Compose for the whole stack, and a
serverless entry for the hosted copy. Money is `decimal(14,2)` with a numeric transformer. Detail in
`docs/ARCHITECTURE.md`, the reasoning in `docs/DECISIONS.md`.

## The hard parts, and what was done about them

**A crash on the first request.** The response-time header was being set in the response's `finish`
handler, after the headers had already gone out. On Node 22 that throws `ERR_HTTP_HEADERS_SENT`, and
it throws inside an event handler, so it takes the process down. The middleware now wraps `writeHead`
and sets the header before the response starts; the header is still there on every response and the
process survives. The comment above `requestContext` records the reason so nobody puts it back.

**Overselling under concurrency.** The end-to-end suite creates twelve invoices in parallel, posts one
six times at once, then races four invoices for the last unit of a product. The expected result is
exactly one posting and stock of zero, never a negative number; the posting path locks the invoice row
and the product row inside the same transaction as the journal entry, and the suite asserts both
outcomes. The same section then fires four identical payments at one invoice and checks the trial
balance still closes.

**Rounding that has to agree with the accountant.** A header discount is split across the lines in
proportion, tax is computed on the discounted base, and the sum of the lines has to equal the invoice
total to the cent. The suite asserts exact figures rather than a tolerance: gross 1000, discount 100
split 40/60, tax 126.00, total 1026.00 — and the receivables account moves by exactly 1026.

**Two companies, one database.** Every query is scoped by the `company_id` on the token, and four
security tests exist to prove it: a record from another company is refused, an audit row carries who,
what, which record, ip and request id, the audit log cannot be written or edited through the API, and
a normal user cannot read it.

## Numbers, measured

| Measure | Number | Where it came from |
| --- | --- | --- |
| Tests | 129 (37 unit, 92 end-to-end), 0 failed | jest results and the e2e log, run 50377004512 |
| Coverage | 59.5% lines, 56.86% statements, 41.23% functions, 32.26% branches | the coverage summary of the same run |
| Response time | p95 33.5 ms over 300 requests at concurrency 15, 0 errors | the load test in that run |
| Backup | dump 157,270 bytes, 10 tables compared, 10 matched | the restore drill in that run |
| Security | 4 named tests, listed on the status page | `security.titles` in the generated file |

Coverage is reported as measured, not rounded up: the branches figure is low because the DTO and
entity classes are mostly declarative and the concurrency paths are covered end to end rather than
line by line.

## What is deliberately not there

No staging deployment: the branch builds, but it has no database of its own, and a "staging" URL that
points at production data would be a lie (recorded as `staging: pending` in `apps/web/public/axes.json`).
No third-party error tracker: errors go to `/api/errors` in the same database. No managed backups on
the free host: the restore drill plus a scheduled `pg_dump` is the story, and it is written down in
`docs/RUNBOOK.md` rather than implied.

---

# دراسة حالة: نظام ERP لشركة تجارة صغيرة

**النسخة الشغالة.** https://erp-accounting-two.vercel.app · **صفحة الحالة.** https://erp-accounting-two.vercel.app/api/status ·
**توثيق الـAPI.** https://erp-accounting-two.vercel.app/docs · **الكود.** https://github.com/moamen-altanahy/erp-sales-purchasing-accounting

## المشكلة

شركة تجارة صغيرة عادةً بتحتفظ بتلات سجلات مش متوافقة: ملف فواتير، وشيت مخزون، ودفتر محاسب. الاختلاف
بينهم مكلف بطريقة محددة: بتتبيع بضاعة مش موجودة، والعميل بيعدي حد الائتمان من غير ما حد ياخد باله،
وميزان المراجعة مش بيقفل آخر الشهر، فيقعد حد يومين يدور على الفرق بإيده. والأنظمة الجاهزة سعرها وحجمها
لشركة أكبر بعشرة أضعاف.

## إيه اللي اتبنى

الفاتورة هي وحدة الشغل. إنشاء فاتورة مش بيحجز حاجة؛ لكن ترحيلها عملية واحدة (transaction) بتخصم من
المخزون، وتكتب القيد المزدوج، وتاخد رقم المستند، وتسجّل الحركة في سجل النشاط — أو مفيش حاجة من ده
بتحصل. المدفوعات والمرتجعات بتعدّل الفاتورة والدفتر مع بعض، وميزان المراجعة والميزانية وقائمة الأرباح
والخسائر والتدفق النقدي وأعمار الديون وتقييم المخزون كلهم مقروءين من القيود نفسها مش محسوبين بإيد.
والواجهة عربي RTL، وأكتر من شركة على نفس النظام، وصلاحيات بتحدد مين يرحّل ومين يقرأ بس ومين مش شايف
سجل النشاط.

## إزاي مبني

NestJS 10 على Node 22 فوق PostgreSQL 16 وTypeORM، وRedis (ومعه بديل داخلي في الذاكرة)، وReact 18 مع Vite
وTailwind للواجهة العربية، وNginx قدامهم، وDocker Compose للستاك كله، ومدخل serverless للنسخة المستضافة.
الفلوس متخزنة `decimal(14,2)` مع transformer بيحوّلها لرقم، مش float. التفاصيل في `docs/ARCHITECTURE.md`
والقرارات في `docs/DECISIONS.md`.

## أصعب الحاجات، وإيه اللي اتعمل فيها

**كراش من أول طلب.** هيدر زمن الاستجابة كان بيتحط في handler الـ`finish`، بعد ما الهيدرز خرجت خلاص. على
Node 22 ده بيرمي `ERR_HTTP_HEADERS_SENT`، وبيرميه جوه event handler، فيوقّع العملية كلها. الإصلاح: الميدلوير
بقى بيلفّ `writeHead` ويحط الهيدر قبل ما الرد يبدأ؛ الهيدر موجود في كل رد والعملية بتكمل. والسبب مكتوب
في تعليق فوق `requestContext` عشان محدش يرجّعه تاني.

**البيع الزيادة تحت التزامن.** الاختبارات الشاملة بتعمل 12 فاتورة بالتوازي، وترحّل واحدة منهم 6 مرات في
نفس اللحظة، وبعدين بتسابق 4 فواتير على آخر قطعة من صنف. النتيجة المتوقعة: ترحيل واحد بالظبط ومخزون صفر،
مش رقم سالب. مسار الترحيل بيعمل قفل على صف الفاتورة وصف الصنف جوه نفس الـtransaction بتاعة القيد،
والاختبار بيتأكد من النتيجتين. ونفس القسم بيرمي 4 دفعات متطابقة على فاتورة واحدة ويتأكد إن ميزان المراجعة
لسه مقفول.

**التقريب اللي لازم يوافق المحاسب.** خصم على مستوى الفاتورة بيتوزّع على السطور بالنسبة، والضريبة بتتحسب
على الصافي بعد الخصم، ومجموع السطور لازم يساوي إجمالي الفاتورة بالقرش. الاختبار بيتأكد من أرقام محددة مش
بهامش سماحية: إجمالي 1000، خصم 100 متوزع 40/60، ضريبة 126.00، إجمالي 1026.00 — وحساب العملاء بيتحرك
بـ1026 بالظبط.

**شركتين على قاعدة بيانات واحدة.** كل استعلام مقيّد بـ`company_id` اللي جوه التوكن، وفيه 4 اختبارات أمان
بتثبت ده: سجل شركة تانية بيترفض، وسطر الـaudit بيحمل مين وإيه وأنهي سجل وip وrequest id، وسجل النشاط مش
بيتكتب أو بيتعدّل من الـAPI، ومستخدم عادي مش قادر يقراه.

## الأرقام، مقاسة

| المقياس | الرقم | مصدره |
| --- | --- | --- |
| الاختبارات | 129 (37 unit و92 end-to-end)، صفر فاشل | نتائج jest وسجل الـe2e، تشغيل 50377004512 |
| التغطية | 59.5% سطور، 56.86% statements، 41.23% دوال، 32.26% branches | ملخص التغطية لنفس التشغيل |
| زمن الاستجابة | p95 = 33.5 مللي ثانية على 300 طلب بتزامن 15، صفر أخطاء | اختبار الضغط في نفس التشغيل |
| النسخ الاحتياطي | dump بحجم 157,270 بايت، 10 جداول اتقارنت و10 اتطابقوا | اختبار الاستعادة في نفس التشغيل |
| الأمان | 4 اختبارات بأسمائها، معروضة على صفحة الحالة | `security.titles` في الملف المولّد |

التغطية معروضة زي ما اتقاست مش مقرّبة لفوق: نسبة الـbranches قليلة لأن الـDTOs والـentities أغلبها
تعريفات، ومسارات التزامن متغطية end-to-end مش سطر بسطر.

## اللي مش موجود بالقصد

مفيش بيئة staging: الفرع بيتبني، لكن مفيش قاعدة بيانات خاصة بيه، ورابط "staging" بيشاور على بيانات
الإنتاج هيبقى كدبة (متسجل `staging: pending` في `apps/web/public/axes.json`). مفيش خدمة تتبع أخطاء
خارجية: الأخطاء بتروح `/api/errors` في نفس قاعدة البيانات. ومفيش نسخ احتياطي مُدار على الاستضافة
المجانية: الحكاية هي اختبار الاستعادة مع `pg_dump` مجدول، ومكتوبة في `docs/RUNBOOK.md` مش مفهومة ضمنًا.
