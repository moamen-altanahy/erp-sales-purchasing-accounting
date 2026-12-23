# نص جاهز للموقع (الصفحة الرئيسية + دراسة الحالة) — طبقة تحليل البيانات

النص ده للـsite lane يحطه زي ما هو في `moamen-altanahy.github.io`. الأرقام مش مكتوبة هنا عن قصد:
الموقع يقرأها من `/api/status` زي باقي الصفحة، عشان ما يبقاش فيه رقم قديم جانب رقم جديد.

---

## عربي — كارت المشروع في الصفحة الرئيسية

**العنوان:** ERP للمبيعات والمشتريات والمحاسبة + طبقة تحليل بيانات

**الوصف:** نظام ERP كامل (فواتير، مخزون، قيد مزدوج بالقرش، صلاحيات، واجهة عربية RTL) وفوقه طبقة
تحليل للقراءة فقط: تنظيف وجودة بيانات بـ٣٠ فحصاً وإصلاحات معتمدة، وداشبوردات مبيعات ومشتريات وربحية
ومخزون وتحصيل، وتصنيف ABC وRFM وتحليل تأخر السداد، وتوقّعات أسبوعية للطلب والمبيعات والتدفق النقدي —
كل نموذج مقارن بخط أساس ومقاس على بيانات لم يرها.

**زر:** جرّب التحليل مباشرة → `/analytics` (يوصل على شاشة الدخول وحساب العرض العام مكتوب فيها، بجانب باقي النظام)

**سطر أمان:** النماذج لا تُنشئ قيداً ولا تحرّك مخزوناً ولا تغيّر حالة فاتورة، وإصلاح جودة البيانات لا
يلمس مستنداً مرحّلاً.

## English — homepage card

**Title:** ERP for sales, purchasing and accounting, with a data-analytics layer

**Description:** A working ERP (invoices, stock, double entry to the piastre, roles, Arabic RTL) with a
read-only analytics layer on top: 30 data-quality checks with approved repairs, dashboards for sales,
purchases, profitability, inventory and collections, ABC and RFM and late-payment analysis, and weekly
forecasts for demand, sales and cash flow - each model measured against a baseline on data it never saw.

**Button:** Open the analytics → `/analytics` (it lands on the sign-in screen with the demo account filled in, beside the rest of the app)

**Safety line:** The models never create a journal entry, move stock or change an invoice status, and a
data-quality repair can never touch a posted document.

---

## عربي — قسم في دراسة الحالة

### طبقة تحليل البيانات

بعد ما النظام بقى فيه فواتير ومخزون وقيود حقيقية، السؤال بقى "إيه اللي البيانات بتقوله؟" — والطبقة دي
بترد على السؤال ده من غير ما تلمس أي مستند.

**قراءة فقط، وبنفس الأرقام.** الطبقة بتقرأ من نفس الجداول اللي النظام بيكتب فيها، عن طريق Views في
مخطط `analytics`، فمفيش نسخ ولا مزامنة ولا تأخير: أي فاتورة تترحّل تظهر في التحليل في الطلب اللي بعده.
وكل استعلام مقيد بشركة التوكن، فالعزل زي ما هو.

**جودة البيانات أولاً.** ٣٠ فحصاً: تكرار أسماء وأرقام وأكواد، قيم ناقصة، أسعار وكميات شاذة، تواريخ غير
منطقية، فواتير لا تطابق بنودها، فواتير مرحّلة بلا قيد، قيود غير متوازنة، أرصدة سالبة، مرتجع أكبر من
المبيع. كل مشكلة ليها درجة خطورة وعدد وسجلات متأثرة، والإصلاحات الممكنة بتتعرض بالقيمة الحالية
والمقترحة وسبب التغيير، وبتحتاج موافقة مستخدم مخوّل، وبتتسجل في سجل النشاط بمين وامتى وقبل وبعد.
واللي مالوش إصلاح آمن — زي صنف بيتباع بأقل من التكلفة — بيقول السبب بدل ما يقترح تعديل سعر.

**داشبوردات وأرقام مفهومة.** مبيعات ومشتريات وربحية ومخزون وعملاء وتحصيل، بفلاتر ومقارنة بالفترة
السابقة، وتصدير CSV وExcel. والمقارنة بتظهر بس لما الفترة السابقة تكفي — مش نسبة على فاتورة واحدة.

**تقسيم العميل والصّنف.** ABC بالإيراد والربح وحركة المخزون، RFM بدرجات وإجراء لكل شريحة، هامش حقيقي بعد
الخصم والمرتجع، أولويات تحصيل بالفلوس والعمر، واكتشاف شذوذ مع سبب كل تنبيه.

**توقّعات بتقول حدودها.** طلب الأصناف والمبيعات الأسبوعية والتدفق النقدي واحتمال نفاد المخزون واحتمال
تأخر السداد: كل نموذج بيتدرب على فترة وبيتقاس على فترة تالية ما شفهاش (تقسيم زمني، وخصائص العميل
محسوبة من فترة التدريب بس)، وبيتقارن بخط أساس، وبيظهر MAE وRMSE وAUC والدقة والاستدعاء. ولما البيانات
متكفيش، النموذج بيقول "بيانات غير كافية" بدل ما يخمّن.

**اللي مش موجود بالقصد.** الطبقة مش بتكتب أي حاجة: لا قيد ولا حركة مخزون ولا حالة فاتورة. والتوقّع
إشارة لقرار، مش بديل عن مراجعة محاسب.

## English — case-study section

### The analytics layer

Once the system held real invoices, stock and journal entries, the next question was what the data
says - and this layer answers it without touching a document.

**Read-only, on the same numbers.** The layer reads the same tables the ERP writes, through views in
an `analytics` schema: no copy, no sync, no lag, so a posted invoice shows up in the next request. Every
query is scoped to the token's company, so isolation is unchanged.

**Data quality first.** Thirty checks: duplicated names, numbers and codes; missing values; price and
quantity outliers; impossible dates; invoices that do not match their own lines; posted invoices with
no entry; unbalanced entries; negative stock; returns larger than the sale. Each finding carries a
severity, a count and the affected records; a proposed repair shows the current value, the proposed
one and the reason, needs an authorised user, and is written to the audit log with who, when, before
and after. A finding with no safe repair - a product sold below cost, for instance - says why instead
of proposing a price change.

**Dashboards that explain themselves.** Sales, purchases, profitability, inventory, customers and
collections, with filters, a like-for-like previous period, and CSV and Excel export. A comparison is
shown only when the previous period is large enough to mean something - never a percentage on a single
invoice.

**Segments that lead to an action.** ABC by revenue, profit and stock movement; RFM with a score and a
recommended action per segment; true margin after discount and returns; collection priorities by money
and age; anomaly detection with the number that triggered each flag.

**Forecasts that state their limits.** Item demand, weekly sales, cash flow, stockout probability and
late-payment probability: each model trains on one window and is scored on a later one it never saw
(time split, customer features computed from the training window only), each is compared with a
baseline, and MAE, RMSE, AUC, precision and recall are shown. When the data is thin the model says so
rather than guessing.

**What is deliberately absent.** The layer writes nothing: no entry, no stock movement, no invoice
status. A forecast is an input to a decision, not a substitute for an accountant's review.
