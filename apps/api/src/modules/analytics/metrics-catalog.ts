/**
 * The definition of every metric the analytics layer returns: where the number comes from, how it
 * is calculated, and what it does NOT mean. The same list is served at GET /api/analytics/catalog
 * and rendered in docs/ANALYTICS.md, so the page and the document cannot drift apart.
 */
export interface MetricDefinition {
  key: string;
  title: string;
  definition: string;
  source: string;
  formula: string;
  grain: string;
  caveat?: string;
}

export const METRIC_CATALOG: MetricDefinition[] = [
  {
    key: 'revenue_net', title: 'صافي الإيراد',
    definition: 'قيمة المبيعات بعد كل خصم بند وخصم فاتورة، بدون ضريبة القيمة المضافة، بعد خصم المرتجعات.',
    source: 'analytics.v_sales_lines (invoices + invoice_items + sales_return_items)',
    formula: 'SUM(line_total − tax_amount) − SUM(returned_net) للفواتير المرحّلة فقط',
    grain: 'بند / فاتورة / يوم / شهر',
    caveat: 'لا يساوي «إجمالي المبيعات» في قائمة الدخل إن كان هناك مرتجعات مسجلة كإيراد سالب في حساب منفصل.',
  },
  {
    key: 'cogs', title: 'تكلفة البضاعة المباعة',
    definition: 'تكلفة كل بند كما سُجلت لحظة الترحيل (متوسط التكلفة المتحرك)، مطروحاً منها تكلفة المرتجعات.',
    source: 'invoice_items.unit_cost + sales_return_items.unit_cost',
    formula: 'SUM(quantity × unit_cost) − SUM(returned_cost)',
    grain: 'بند / فاتورة / فترة',
    caveat: 'تكلفة تاريخية وقت البيع، وليست تكلفة الاستبدال الحالية.',
  },
  {
    key: 'gross_profit', title: 'الربح الإجمالي التحليلي',
    definition: 'صافي الإيراد ناقص تكلفة البضاعة المباعة، على مستوى البند.',
    source: 'analytics.v_sales_lines',
    formula: 'revenue_net − cogs',
    grain: 'بند / صنف / عميل / فترة',
    caveat: 'لا يشمل مصاريف تشغيلية ولا إهلاكاً؛ لذلك ليس صافي ربح.',
  },
  {
    key: 'margin_pct', title: 'نسبة الهامش',
    definition: 'نسبة الربح الإجمالي التحليلي إلى صافي الإيراد.',
    source: 'analytics.v_sales_lines',
    formula: '(revenue_net − cogs) / revenue_net × 100',
    grain: 'أي تجميع',
    caveat: 'غير معرّفة عند إيراد صفر، وتُعاد null بدل صفر.',
  },
  {
    key: 'discounts', title: 'الخصومات',
    definition: 'كل خصم بند وخصم فاتورة، موزّعاً على البنود كما وزّعه محرك الفاتورة.',
    source: 'analytics.v_sales_lines.discount',
    formula: 'SUM(quantity × unit_price − (line_total − tax_amount))',
    grain: 'بند / فترة',
  },
  {
    key: 'returns', title: 'المرتجعات',
    definition: 'قيمة المرتجعات بدون ضريبة، منسوبة إلى بند الفاتورة الأصلي.',
    source: 'sales_return_items',
    formula: 'SUM(returned_net)',
    grain: 'بند / صنف / عميل / فترة',
  },
  {
    key: 'invoices_count', title: 'عدد الفواتير',
    definition: 'عدد الفواتير المرحّلة في الفترة (بلا مسودات ولا ملغاة).',
    source: 'analytics.v_sales_lines',
    formula: 'COUNT(DISTINCT invoice_id)',
    grain: 'فترة',
  },
  {
    key: 'aov', title: 'متوسط قيمة الفاتورة',
    definition: 'صافي الإيراد مقسوماً على عدد الفواتير.',
    source: 'analytics.v_sales_lines',
    formula: 'revenue_net / invoices_count',
    grain: 'فترة',
  },
  {
    key: 'receivables_open', title: 'المستحق على العملاء',
    definition: 'إجمالي ما لم يُحصّل من فواتير مرحّلة (بعد الدفعات والمرتجعات).',
    source: 'analytics.v_invoices',
    formula: 'SUM(total − paid_amount − returned_amount) WHERE status IN (posted, partially_paid)',
    grain: 'لحظي',
    caveat: 'يتضمن الضريبة، لأنه المبلغ الفعلي المطلوب من العميل.',
  },
  {
    key: 'overdue', title: 'المتأخر',
    definition: 'المستحق الذي تجاوز تاريخ استحقاقه.',
    source: 'analytics.v_invoices',
    formula: 'SUM(outstanding) WHERE due_date < today',
    grain: 'لحظي',
  },
  {
    key: 'aging', title: 'أعمار الديون',
    definition: 'توزيع المستحق على فئات تأخر (غير مستحق، ١-٣٠، ٣١-٦٠، ٦١-٩٠، أكثر من ٩٠).',
    source: 'analytics.v_invoices',
    formula: 'bucket(today − due_date)',
    grain: 'لحظي',
  },
  {
    key: 'dso', title: 'متوسط أيام التحصيل (تقريبي)',
    definition: 'عدد الأيام اللازمة تقريباً لتحصيل المبيعات، على نافذة ٩٠ يوماً.',
    source: 'analytics.v_invoices',
    formula: 'المستحق على فواتير آخر ٩٠ يوماً / صافي إيراد آخر ٩٠ يوماً × ٩٠',
    grain: 'نافذة ٩٠ يوماً',
    caveat: 'تقريبي: يعتمد على نافذة ثابتة وليس على تدفق نقدي فعلي يومياً.',
  },
  {
    key: 'abc', title: 'تصنيف ABC',
    definition: 'ترتيب الأصناف تنازلياً حسب الإيراد أو الربح أو حركة الكمية، ثم تقسيم تراكمي: A أول ٨٠%، B حتى ٩٥%، C الباقي.',
    source: 'analytics.v_sales_lines',
    formula: 'ترتيب + نسبة تراكمية من الإجمالي',
    grain: 'صنف',
    caveat: 'التصنيف يتغيّر مع الفترة المختارة؛ قارن نفس الطول الزمني عند المقارنة.',
  },
  {
    key: 'rfm', title: 'RFM',
    definition: 'تقسيم العملاء بثلاثة أبعاد: حداثة آخر شراء، تكرار الشراء، وقيمة الشراء. كل بُعد يُمنح درجة ١-٥ بمقارنة العميل ببقية العملاء.',
    source: 'analytics.v_sales_lines + analytics.v_customers',
    formula: 'R = أيام منذ آخر شراء (الأقل أفضل)، F = عدد الفواتير، M = صافي الإيراد',
    grain: 'عميل',
    caveat: 'درجات نسبية داخل نفس الشركة والفترة، لا مطلقة.',
  },
  {
    key: 'collection_priority', title: 'أولوية التحصيل',
    definition: 'ترتيب العملاء للتحصيل بوزن ٦٠% لحجم المبلغ المتأخر و٤٠% لعمر أقدم تأخر.',
    source: 'analytics.v_invoices',
    formula: '0.6 × (overdue / max overdue) + 0.4 × (oldest days late / max)',
    grain: 'عميل',
    caveat: 'ترتيب نسبي داخل الشركة، ويُعاد احتسابه مع كل تغيّر في المبالغ.',
  },
  {
    key: 'late_probability', title: 'احتمال التأخر في السداد',
    definition: 'نموذج انحدار لوجستي يتوقع احتمال سداد الفاتورة بعد تاريخ استحقاقها.',
    source: 'analytics.v_invoices + analytics.v_payments',
    formula: 'logistic(intercept + Σ coefficient × standardized feature): مدة السماح، قيمة الفاتورة، متوسط تأخر العميل، نسبة تأخره، عدد فواتيره',
    grain: 'فاتورة / عميل',
    caveat: 'يُدرَّب ويُقاس بتقسيم زمني، وخصائص العميل محسوبة من فترة التدريب فقط. الفواتير التي لم يُحسم أمرها (لم تستحق أو تأخرت أقل من ٣٠ يوماً) مستبعدة.',
  },
  {
    key: 'demand_forecast', title: 'توقّع الطلب',
    definition: 'توقّع كمية الصنف في الفترات القادمة بنموذج بسيط قابل للتفسير، مقارنة بخط أساس.',
    source: 'analytics.v_sales_lines',
    formula: 'أفضل نموذج بخطأ MAE أقل على بيانات لم يرها: متوسط متحرك، آخر قيمة موسمية، هولت-وينترز، أو انحدار موسمي',
    grain: 'أسبوع / يوم لكل صنف',
    caveat: 'يفترض استمرار النمط التاريخي. لا يغيّر مخزوناً ولا قيداً، ونطاقه من تشتت أخطاء النموذج فقط.',
  },
  {
    key: 'stockout_probability', title: 'احتمال نفاد المخزون',
    definition: 'احتمال أن يتجاوز الطلب خلال مدة التوريد الرصيد الحالي.',
    source: 'analytics.v_products + توقّع الطلب',
    formula: '1 − Φ((stock − μ) / σ) حيث μ = الطلب اليومي × مدة التوريد و σ من انحراف أخطاء النموذج',
    grain: 'صنف',
    caveat: 'يفترض أن الطلب اليومي مستقل وطبيعي التوزيع؛ مدة التوريد ١٤ يوماً افتراضياً وقابلة للتغيير.',
  },
  {
    key: 'expected_collections', title: 'التحصيل المتوقع',
    definition: 'التدفق النقدي المتوقع أسبوعياً من الفواتير المفتوحة، بناءً على سلوك سداد كل عميل.',
    source: 'analytics.v_invoices + analytics.v_payments',
    formula: 'لكل فاتورة: المتبقي × احتمال السداد في الأسبوع k، والاحتمال من نسبة فواتير العميل المسددة في الأسبوع k',
    grain: 'أسبوع',
    caveat: 'العميل بلا تاريخ كافٍ يستخدم متوسط الشركة. النطاق ±٢٥% يعكس التشتت وليس ضماناً.',
  },
  {
    key: 'cashflow_net', title: 'صافي التدفق النقدي المتوقع',
    definition: 'التحصيل المتوقع ناقص متوسط التدفق الخارج التاريخي للشراء.',
    source: 'analytics.v_purchases + التحصيل المتوقع',
    formula: 'expected collections − متوسط قيمة فواتير الشراء الأسبوعية (٦ أشهر)',
    grain: 'أسبوع',
    caveat: 'لا يشمل رواتب أو إيجارات أو ضرائب غير مسجلة في النظام، ولا يُنشئ أي قيد.',
  },
  {
    key: 'slow_moving', title: 'أصناف راكدة',
    definition: 'أصناف لها رصيد ولم تُبع خلال عدد الأيام المحدد (٦٠ يوماً افتراضياً).',
    source: 'analytics.v_products + analytics.v_sales_lines',
    formula: 'MAX(sale date) IS NULL OR today − MAX(sale date) ≥ slowDays',
    grain: 'صنف',
  },
  {
    key: 'days_of_cover', title: 'أيام التغطية',
    definition: 'عدد الأيام التي يكفيها الرصيد الحالي بمعدل البيع اليومي في آخر ٩٠ يوماً.',
    source: 'analytics.v_products + analytics.v_sales_lines',
    formula: 'stock_qty / (كمية آخر ٩٠ يوماً / ٩٠)',
    grain: 'صنف',
    caveat: 'null عندما لا توجد مبيعات في آخر ٩٠ يوماً.',
  },
  {
    key: 'anomaly', title: 'شذوذ',
    definition: 'قيمة بعيدة إحصائياً عن المعتاد، مع الرقم الذي أطلق التنبيه والسبب.',
    source: 'analytics.v_daily_sales + analytics.v_sales_lines + analytics.v_payments',
    formula: 'انحراف معدّل (وسيط + MAD) للمبيعات اليومية، IQR × ٣ للأسعار، ٩٩th مئين للكميات، ٥× وسيط للتحصيل',
    grain: 'يوم / بند / دفعة',
    caveat: 'الشذوذ ليس خطأً بالضرورة؛ قد يكون طلباً حقيقياً. القرار للمستخدم.',
  },
  {
    key: 'data_quality_score', title: 'درجة جودة البيانات',
    definition: 'مؤشر من ١٠٠ يخصم ٨ نقاط لكل مشكلة عالية الخطورة، ٣ للمتوسطة، ١ للمنخفضة.',
    source: '٣٠ فحصاً على بيانات الشركة',
    formula: 'max(0, 100 − 8×high − 3×medium − 1×low)',
    grain: 'لحظي',
    caveat: 'الدرجة وسيلة متابعة داخلية، وليست شهادة تدقيق.',
  },
];
