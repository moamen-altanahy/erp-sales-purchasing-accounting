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

## The analytics layer

A read-only layer sits on the same database and reads the same rows the invoices and journal entries
write: data cleaning and quality (30 checks, severities, a score, and approved fixes limited to master
data with every decision in the audit log), dashboards for sales, purchases, profitability, inventory
and collections, ABC classification by revenue, profit and stock movement, RFM segmentation, true
margin after discount and returns, late-payment analysis with collection priorities, and weekly
forecasts for item demand, sales and cash flow, each measured against a baseline on a time-ordered
split.

It opens at [/analytics](/analytics) on the sign-in screen with the public demo account already filled
in, next to the rest of the app. Two
properties make it safe to show: the models never create a journal entry, move stock or change an
invoice status, and a quality fix can never touch a posted document.

## Numbers, measured (CI run 51568089022, dispatched on main at commit 0c74416)

| Measure | Number | Where it came from |
| --- | --- | --- |
| Tests | 239 (122 unit and integration, 117 end-to-end), 0 failed | jest results and the e2e log of the last green run; the live figure is on [/status](/status) |
| Coverage | 81.75% lines | the coverage summary of the same run; every figure is on [/status](/status) |
| Response time | p95 34.1 ms over 300 requests at concurrency 15, 0 errors | the load test of the run that carried the analytics layer |
| Backup | dump 187,270 bytes, 10 tables compared, 10 matched | the restore drill of the same run; `pg_restore` printed one warning it ignored, an unrecognised `transaction_timeout` parameter because the client is pg_dump 14 against a server 17, and it is recorded in the run output and on `/status` rather than dropped |
| Security | 4 named tests, listed on the status page | `security.titles` in the generated file |
| Data quality | 97/100 over 324 records in the production database, one real finding: SKU-EDGE-LOSS priced 40 against a cost of 75 | the analytics quality report of the production deployment, read on 23 December 2026 |
| Late payment | insufficient data: 21 resolved invoices against a 30 minimum, reported as such instead of a model | the analytics collections report |

Staging is a different database with its own demo seed, so its quality screen reads differently by
design: 96 out of 100 over 435 records at the same check, two findings instead of one. The score is
recomputed from live rows, so both figures move as the data does.

Coverage is reported as measured, not rounded up: the branches figure is low because the DTO and
entity classes are mostly declarative and the concurrency paths are covered end to end rather than
line by line.

## What is deliberately not there

Staging is a real second deployment on its own database, and its health check names the commit it was
built from, so a reader can tell the two apart. No third-party error tracker: errors go to `/api/errors` in the same database. No managed backups on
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

## طبقة تحليل البيانات

طبقة قراءة فقط فوق نفس قاعدة البيانات، تقرأ نفس الصفوف التي تكتبها الفواتير والقيود: تنظيف وجودة
بيانات (٣٠ فحصاً، ودرجات خطورة، ودرجة، وإصلاحات معتمدة محدودة بالبيانات الأساسية وكل قرار في سجل
النشاط)، وداشبوردات مبيعات ومشتريات وربحية ومخزون وتحصيل، وتصنيف ABC بالإيراد والربح وحركة المخزون،
وتقسيم RFM للعملاء، وهامش حقيقي بعد الخصم والمرتجع، وتحليل تأخر السداد وأولويات التحصيل، وتوقّعات
أسبوعية لطلب الأصناف والمبيعات والتدفق النقدي، وكل نموذج مقارن بخط أساس ومقاس على بيانات لم يرها.

تفتح على [/analytics](/analytics) على شاشة الدخول وحساب العرض العام مكتوب فيها بالفعل، بجانب باقي النظام. وخاصيتان تجعلان عرضها آمناً:
النماذج لا تُنشئ قيداً ولا تحرّك مخزوناً ولا تغيّر حالة فاتورة، وإصلاح جودة البيانات لا يلمس مستنداً مرحّلاً.

## الأرقام، مقاسة (تشغيل CI رقم 51568089022، شُغِّل يدوياً على main، الالتزام 0c74416)

| المقياس | الرقم | مصدره |
| --- | --- | --- |
| الاختبارات | 239 (122 وحدة وتكامل، 117 شامل)، صفر فاشل | نتائج jest وسجل الـe2e في آخر تشغيل ناجح؛ الرقم الحيّ على [/status](/status) |
| التغطية | 81.75% سطور | ملخص التغطية لنفس التشغيل، وكل رقم على [/status](/status) |
| زمن الاستجابة | p95 = 34.1 مللي ثانية على 300 طلب بتزامن 15، صفر أخطاء | اختبار الضغط في التشغيل الذي حمل طبقة التحليل |
| النسخ الاحتياطي | dump بحجم 187,270 بايت، 10 جداول اتقارنت و10 اتطابقوا | اختبار الاستعادة في نفس التشغيل؛ وpg_restore طبع تحذيراً واحداً تجاهله عن معامل transaction_timeout غير المعروف (العميل pg_dump 14 والسيرفر 17)، وهو مسجَّل في مخرجات التشغيل وعلى `/status` بدل ما يتشال من السجل |
| الأمان | 4 اختبارات بأسمائها، معروضة على صفحة الحالة | `security.titles` في الملف المولّد |
| جودة البيانات | 97/100 على 324 سجلاً في قاعدة الإنتاج، ومشكلة حقيقية واحدة: SKU-EDGE-LOSS بسعر 40 مقابل تكلفة 75 | تقرير جودة البيانات في نشر الإنتاج، مقروء في 23 ديسمبر 2026 |
| تأخر السداد | بيانات غير كافية: 21 فاتورة محسومة مقابل حد أدنى 30، ويُقال ذلك بدل تقديم نموذج | تقرير التحصيل في نفس النشر |

بيئة staging قاعدة بيانات تانية ببذرة عرض خاصة بيها، فأرقام شاشة الجودة فيها مختلفة بالقصد: 96 من 100
على 435 سجلاً في نفس الفحص، وبمشكلتين مش واحدة. والدرجة بتتحسب من الصفوف الحية، فالرقمين بيتحركوا مع
البيانات.

التغطية معروضة زي ما اتقاست مش مقرّبة لفوق: نسبة الـbranches قليلة لأن الـDTOs والـentities أغلبها
تعريفات، ومسارات التزامن متغطية end-to-end مش سطر بسطر.

## اللي مش موجود بالقصد

بيئة staging نشر تاني حقيقي على قاعدة بيانات منفصلة، وفحص الصحة فيها بيقول الـcommit اللي اتبنت منه،
فالقارئ يقدر يفرّق بينهم. مفيش خدمة تتبع أخطاء
خارجية: الأخطاء بتروح `/api/errors` في نفس قاعدة البيانات. ومفيش نسخ احتياطي مُدار على الاستضافة
المجانية: الحكاية هي اختبار الاستعادة مع `pg_dump` مجدول، ومكتوبة في `docs/RUNBOOK.md` مش مفهومة ضمنًا.
