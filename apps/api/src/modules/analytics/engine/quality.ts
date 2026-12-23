/**
 * Data-quality engine.
 *
 * It only ever READS the dataset it is given and returns findings. It never edits a posted
 * financial record: the single place a fix is applied is AnalyticsService.applyFixes, which
 * refuses anything that is not master data (customer / product / supplier) and writes the
 * before-and-after value into the activity log.
 */
import { dayKey, median, quantile, round, sum } from './metrics';

export type Severity = 'high' | 'medium' | 'low';

export interface QualityCustomer { id: string; code: string; name: string; phone?: string; email?: string; creditLimit?: number; createdAt?: string }
export interface QualityProduct { id: string; sku: string; name: string; category?: string; price: number; cost: number; stockQty: number; reorderLevel?: number; isActive?: boolean }
export interface QualityInvoice {
  id: string; number: string; customerId: string; date: string; dueDate?: string; status: string;
  subtotal: number; discount: number; taxTotal: number; total: number; paidAmount: number; returnedAmount: number;
}
export interface QualityLine {
  id: string; invoiceId: string; productId: string; quantity: number; unitPrice: number; unitCost: number;
  discountAmount: number; allocatedDiscount: number; taxAmount: number; lineTotal: number; returnedQty: number;
}
export interface QualityPayment { id: string; invoiceId: string; customerId: string; date: string; amount: number; isCancelled: boolean }
export interface QualityEntry {
  id: string; number: string; date: string; status: string; totalDebit: number; totalCredit: number;
  sumDebit: number; sumCredit: number; sourceType?: string; sourceId?: string; lineCount: number;
}
export interface QualityMovement { id: string; productId: string; type: string; quantity: number; balanceAfter: number; date: string }
export interface QualityReturn { id: string; invoiceId: string; netTotal: number; taxTotal: number; total: number; date: string }

export interface QualityDataset {
  today: string;
  customers: QualityCustomer[];
  products: QualityProduct[];
  invoices: QualityInvoice[];
  lines: QualityLine[];
  payments: QualityPayment[];
  entries: QualityEntry[];
  movements: QualityMovement[];
  returns: QualityReturn[];
}

/** A change the system proposes and a person approves. Master data only. */
export interface QualityFix {
  kind: 'trim_text' | 'fill_text' | 'set_number';
  entity: 'customer' | 'product';
  recordId: string;
  recordLabel: string;
  field: string;
  before: string | number | null;
  after: string | number | null;
  why: string;
}

export interface QualityRecordRef { id: string; label: string }

export interface QualityIssue {
  /** Stable across runs while the defect exists, so an approval can name it. */
  id: string;
  type: string;
  severity: Severity;
  title: string;
  detail: string;
  count: number;
  records: QualityRecordRef[];
  recordsTruncated: boolean;
  fixable: boolean;
  /** The first fix, kept for the single-record case and for older callers. */
  fix?: QualityFix;
  /** Every fix this finding can offer, one per record. A grouped finding is split before it is
   *  returned, so in practice this is one, but the array is what makes that possible. */
  fixes?: QualityFix[];
  /** why nothing can be approved automatically, said in the report rather than left to the reader */
  noAutoFixReason: string | null;
  /** Financial rows are reviewed by a person in the accounting screens; the system never rewrites them. */
  reviewOnly: boolean;
}

const MAX_RECORDS = 25;

/**
 * Why a finding has no approve button. A quality screen that offers "fix" on a pricing decision or a
 * posted journal entry would be inviting exactly the mistake the layer exists to prevent, so the
 * reason is shown next to the finding instead of being left implicit.
 */
const NO_AUTO_FIX_REASON: Record<string, string> = {
  product_below_cost: 'تسعير صنف تحت التكلفة قرار تجاري: تغيير السعر أو التكلفة يغيّر هامش كل فاتورة قادمة، فلا يوجد إصلاح آمن تلقائي',
  product_price_not_positive: 'سعر الصنف يحدده المستخدم؛ لا يصح أن يخترع النظام سعراً',
  product_cost_missing: 'التكلفة تأتي من فاتورة الشراء أو من قرار المستخدم، ولا تُقدَّر تلقائياً',
  product_duplicate_sku: 'دمج صنفين يحوّل حركات مخزون وفواتير بينهما: يحتاج قراراً ومراجعة بشرية',
  product_duplicate_name: 'تمييز صنفين متشابهين قرار للمستخدم، وليس تعديلاً آلياً للاسم',
  customer_duplicate_phone: 'الرقم نفسه على عميلين: لا يمكن معرفة الرقم الصحيح لأحدهما آلياً',
  customer_missing_phone: 'لا يصح اختلاق رقم هاتف',
  customer_missing_email: 'لا يصح اختلاق بريد إلكتروني',
  invoice_total_mismatch: 'مستند مالي مرحّل: لا يُعدَّل تلقائياً',
  invoice_posted_without_entry: 'قيد محاسبي ناقص: يُعالج بقيد يدوي يراجعه محاسب',
  invoice_date_in_future: 'تاريخ مستند مالي مرحّل: يحتاج مراجعة بشرية',
  invoice_due_before_date: 'تاريخ استحقاق على مستند مرحّل: يحتاج مراجعة بشرية',
  payment_exceeds_invoice: 'حركة نقدية مسجلة: لا تُعدَّل تلقائياً',
  payment_before_invoice: 'حركة نقدية مسجلة: لا تُعدَّل تلقائياً',
  entry_unbalanced: 'قيد غير متوازن: يحتاج قيد تصحيح من محاسب',
  entry_header_mismatch: 'رأس قيد لا يطابق سطوره: يحتاج مراجعة محاسب',
  entry_without_two_lines: 'قيد بأقل من سطرين: يحتاج مراجعة محاسب',
  entry_date_in_future: 'قيد بتاريخ مستقبلي: يحتاج مراجعة محاسب',
  stock_negative_balance: 'حركة مخزون سالبة: تُصحح بجرد أو حركة تسوية يعتمدها المستخدم',
  returned_more_than_sold: 'مرتجع أكبر من المبيع: يحتاج مراجعة المستندات',
  invoice_line_orphan_product: 'بند لصنف غير موجود: يحتاج مراجعة',
  invoice_orphan_customer: 'فاتورة بلا عميل: يحتاج مراجعة',
  line_price_outlier: 'سعر بند شاذ: قد يكون خصماً حقيقياً، والقرار للمستخدم',
  line_quantity_outlier: 'كمية بند شاذة: قد تكون طلباً حقيقياً، والقرار للمستخدم',
};
const norm = (s?: string) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const cents = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100);

function issue(
  type: string, severity: Severity, title: string, detail: string,
  refs: QualityRecordRef[], fixes: QualityFix[] = [], reviewOnly = true,
): QualityIssue | null {
  if (!refs.length) return null;
  const first = fixes[0];
  return {
    id: `dq:${type}`,
    type,
    severity,
    title,
    detail,
    count: refs.length,
    records: refs.slice(0, MAX_RECORDS),
    recordsTruncated: refs.length > MAX_RECORDS,
    fixable: fixes.length > 0,
    fix: first,
    fixes: fixes.length > 1 ? fixes : undefined,
    noAutoFixReason: fixes.length > 0 ? null : NO_AUTO_FIX_REASON[type] || 'مراجعة بشرية: لا يوجد إصلاح آمن يمكن تنفيذه تلقائياً',
    reviewOnly: fixes.length === 0 ? reviewOnly : false,
  };
}

/** Groups rows by a normalised key and returns only the groups with more than one row. */
function duplicateGroups<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (!k) continue;
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  for (const [k, list] of map) if (list.length < 2) map.delete(k);
  return map;
}

/**
 * Runs every check and returns findings ordered by severity then size.
 * `today` is passed in so the same dataset always produces the same report.
 */
export function runQualityChecks(ds: QualityDataset): QualityIssue[] {
  const out: (QualityIssue | null)[] = [];
  const today = dayKey(ds.today);
  const productById = new Map(ds.products.map((p) => [p.id, p]));
  const customerById = new Map(ds.customers.map((c) => [c.id, c]));
  const invoiceById = new Map(ds.invoices.map((i) => [i.id, i]));
  const linesByInvoice = new Map<string, QualityLine[]>();
  for (const l of ds.lines) {
    const list = linesByInvoice.get(l.invoiceId);
    if (list) list.push(l);
    else linesByInvoice.set(l.invoiceId, [l]);
  }

  // ---- master data: customers --------------------------------------------------------------
  const byName = duplicateGroups(ds.customers, (c) => norm(c.name));
  const dupNameRefs: QualityRecordRef[] = [];
  const dupNameFixes: QualityFix[] = [];
  for (const [name, list] of byName) {
    const ordered = [...list].sort((a, b) => a.code.localeCompare(b.code));
    const keep = ordered[0];
    for (const extra of ordered.slice(1)) {
      dupNameRefs.push({ id: extra.id, label: `${extra.code} · ${extra.name}` });
      dupNameFixes.push({
        kind: 'trim_text', entity: 'customer', recordId: extra.id, recordLabel: `${extra.code} · ${extra.name}`,
        field: 'name', before: extra.name, after: `${extra.name} (${extra.code})`,
        why: `الاسم مكرر مع ${keep.code}؛ إضافة الكود تجعل كل سجل قابل للتمييز بلا حذف بيانات`,
      });
    }
    void name;
  }
  out.push(issue('customer_duplicate_name', 'medium', 'عملاء بنفس الاسم', 'اسمان متطابقان بعد تجاهل المسافات وحالة الأحرف يجعلان التحصيل والتقارير تخلط بين عميلين.', dupNameRefs, dupNameFixes));

  const byPhone = duplicateGroups(ds.customers.filter((c) => norm(c.phone)), (c) => norm(c.phone));
  out.push(issue('customer_duplicate_phone', 'high', 'رقم هاتف واحد لأكثر من عميل', 'الرقم نفسه على أكثر من عميل: أي اتصال تحصيل قد يذهب للشخص الخطأ.', [...byPhone.values()].flat().map((c) => ({ id: c.id, label: `${c.code} · ${c.name}` }))));

  out.push(issue('customer_missing_phone', 'low', 'عميل بدون رقم هاتف', 'لا يمكن تحصيل أو تذكير عميل بلا رقم.', ds.customers.filter((c) => !norm(c.phone)).map((c) => ({ id: c.id, label: `${c.code} · ${c.name}` }))));

  const noEmail = ds.customers.filter((c) => !norm(c.email));
  out.push(issue('customer_missing_email', 'low', 'عميل بدون بريد إلكتروني', 'الفاتورة الإلكترونية والتذكير بالبريد يحتاجان عنواناً.', noEmail.map((c) => ({ id: c.id, label: `${c.code} · ${c.name}` }))));

  // A credit limit of zero while the customer actually buys on credit: the limit is not being enforced.
  const creditRefs: QualityRecordRef[] = [];
  const creditFixes: QualityFix[] = [];
  const limits = ds.customers.map((c) => Number(c.creditLimit) || 0).filter((n) => n > 0);
  const typicalLimit = limits.length ? round(median(limits), 0) : 0;
  for (const c of ds.customers) {
    const open = ds.invoices.filter((i) => i.customerId === c.id && ['posted', 'partially_paid'].includes(i.status));
    const owed = sum(open.map((i) => i.total - i.paidAmount - i.returnedAmount));
    if (owed > 0 && (!c.creditLimit || Number(c.creditLimit) <= 0) && typicalLimit > 0) {
      creditRefs.push({ id: c.id, label: `${c.code} · ${c.name} · مستحق ${round(owed)}` });
      creditFixes.push({
        kind: 'set_number', entity: 'customer', recordId: c.id, recordLabel: `${c.code} · ${c.name}`,
        field: 'creditLimit', before: Number(c.creditLimit) || 0, after: typicalLimit,
        why: `عميل عليه مستحقات بلا حد ائتمان؛ الحد النموذجي في الشركة ${typicalLimit}`,
      });
    }
  }
  out.push(issue('customer_credit_limit_missing', 'medium', 'عميل عليه مستحقات بلا حد ائتمان', 'الحد الائتماني صفر أو فارغ مع وجود رصيد مستحق، أي أن قاعدة الحد الائتماني لا تُطبَّق على هذا العميل.', creditRefs, creditFixes));

  // ---- master data: products ---------------------------------------------------------------
  const bySku = duplicateGroups(ds.products, (p) => norm(p.sku));
  out.push(issue('product_duplicate_sku', 'high', 'كود صنف مكرر', 'الكود هو مفتاح الصنف في المخزون والتسعير؛ تكراره يخلط الحركات بين صنفين.', [...bySku.values()].flat().map((p) => ({ id: p.id, label: `${p.sku} · ${p.name}` }))));

  const prodByName = duplicateGroups(ds.products, (p) => norm(p.name));
  out.push(issue('product_duplicate_name', 'medium', 'أصناف بنفس الاسم', 'صنفان بنفس الاسم بأكواد مختلفة: تقارير الأصناف ستفصل بينهما بالخطأ.', [...prodByName.values()].flat().map((p) => ({ id: p.id, label: `${p.sku} · ${p.name}` }))));

  const noCategory = ds.products.filter((p) => !norm(p.category));
  out.push(issue('product_missing_category', 'medium', 'صنف بدون تصنيف', 'التحليل حسب التصنيف يحتاج تصنيفاً لكل صنف؛ بدونها تظهر مبيعات في بند "غير مصنف".', noCategory.map((p) => ({ id: p.id, label: `${p.sku} · ${p.name}` })), noCategory.map((p) => ({
    kind: 'fill_text' as const, entity: 'product' as const, recordId: p.id, recordLabel: `${p.sku} · ${p.name}`,
    field: 'category', before: p.category ?? null, after: 'غير مصنف',
    why: 'تصنيف افتراضي واضح، يمكن للمستخدم تغييره لاحقاً',
  }))));

  const badPrice = ds.products.filter((p) => !(Number(p.price) > 0));
  out.push(issue('product_price_not_positive', 'high', 'صنف بسعر صفر أو أقل', 'البيع بسعر غير موجب يفسد هامش الربح وتصنيف ABC.', badPrice.map((p) => ({ id: p.id, label: `${p.sku} · ${p.name} · سعر ${p.price}` }))));

  const noCost = ds.products.filter((p) => !(Number(p.cost) > 0));
  out.push(issue('product_cost_missing', 'medium', 'صنف بدون تكلفة', 'بدون تكلفة لا يمكن حساب هامش حقيقي ولا تقييم مخزون.', noCost.map((p) => ({ id: p.id, label: `${p.sku} · ${p.name}` }))));

  const belowCost = ds.products.filter((p) => Number(p.cost) > 0 && Number(p.price) > 0 && Number(p.price) < Number(p.cost));
  out.push(issue('product_below_cost', 'medium', 'صنف يُباع بأقل من التكلفة', 'كل فاتورة على هذا الصنف تحقق خسارة؛ يحتاج قرار تسعير من المستخدم.', belowCost.map((p) => ({ id: p.id, label: `${p.sku} · ${p.name} · سعر ${p.price} / تكلفة ${p.cost}` }))));

  const reorderLevels = ds.products.map((p) => Number(p.reorderLevel) || 0).filter((n) => n > 0);
  const typicalReorder = reorderLevels.length ? Math.round(median(reorderLevels)) : 0;
  const noReorder = ds.products.filter((p) => !(Number(p.reorderLevel) > 0) && typicalReorder > 0);
  out.push(issue('product_reorder_missing', 'low', 'صنف بلا حد إعادة طلب', 'بدون حد إعادة طلب لا ينبّه النظام قبل نفاد الصنف.', noReorder.map((p) => ({ id: p.id, label: `${p.sku} · ${p.name}` })), noReorder.map((p) => ({
    kind: 'set_number' as const, entity: 'product' as const, recordId: p.id, recordLabel: `${p.sku} · ${p.name}`,
    field: 'reorderLevel', before: Number(p.reorderLevel) || 0, after: typicalReorder,
    why: `الحد النموذجي في الشركة ${typicalReorder}`,
  }))));

  const negStock = ds.products.filter((p) => Number(p.stockQty) < 0);
  out.push(issue('product_negative_stock', 'high', 'صنف برصيد سالب', 'المخزون السالب يخالف قاعدة منع البيع بدون رصيد ويفسد تقييم المخزون.', negStock.map((p) => ({ id: p.id, label: `${p.sku} · ${p.name} · ${p.stockQty}` }))));

  // ---- documents ---------------------------------------------------------------------------
  const byNumber = duplicateGroups(ds.invoices, (i) => norm(i.number));
  out.push(issue('invoice_duplicate_number', 'high', 'رقم فاتورة مكرر', 'رقمان متطابقان يجعلان الترحيل المزدوج والتتبع مستحيلاً.', [...byNumber.values()].flat().map((i) => ({ id: i.id, label: `${i.number} · ${i.date}` }))));

  const mismatch: QualityRecordRef[] = [];
  for (const inv of ds.invoices) {
    if (inv.status === 'draft' || inv.status === 'cancelled') continue;
    const lines = linesByInvoice.get(inv.id) || [];
    if (!lines.length) { mismatch.push({ id: inv.id, label: `${inv.number} · بلا بنود` }); continue; }
    const lineGross = sum(lines.map((l) => cents(l.quantity * l.unitPrice)));
    const lineDisc = sum(lines.map((l) => cents(l.discountAmount) + cents(l.allocatedDiscount)));
    const lineTax = sum(lines.map((l) => cents(l.taxAmount)));
    const lineTotal = sum(lines.map((l) => cents(l.lineTotal)));
    const headerTotal = cents(inv.total);
    const expected = lineGross - lineDisc + lineTax;
    if (Math.abs(expected - headerTotal) > 1 || Math.abs(cents(inv.subtotal) - lineGross) > 1 || Math.abs(lineTotal - headerTotal) > 1 || Math.abs(cents(inv.taxTotal) - lineTax) > 1) {
      mismatch.push({ id: inv.id, label: `${inv.number} · إجمالي ${round(inv.total)} مقابل بنود ${round(expected / 100)}` });
    }
  }
  out.push(issue('invoice_total_mismatch', 'high', 'إجمالي فاتورة لا يساوي مجموع بنودها', 'اختلاف بين رأس الفاتورة وبنودها يعني تعديلاً خارج المسار المحاسبي.', mismatch));

  const future = ds.invoices.filter((i) => dayKey(i.date) > today);
  out.push(issue('invoice_date_in_future', 'medium', 'فاتورة بتاريخ مستقبلي', 'تاريخ بعد اليوم يجعل التقارير تسبق الواقع.', future.map((i) => ({ id: i.id, label: `${i.number} · ${dayKey(i.date)}` }))));

  const dueBefore = ds.invoices.filter((i) => i.dueDate && dayKey(i.dueDate) < dayKey(i.date));
  out.push(issue('invoice_due_before_date', 'medium', 'تاريخ استحقاق قبل تاريخ الفاتورة', 'يجعل الفاتورة متأخرة من يوم إنشائها ويشوّه تقرير الأعمار.', dueBefore.map((i) => ({ id: i.id, label: `${i.number} · ${dayKey(i.date)} ← ${dayKey(i.dueDate)}` }))));

  const posted = ds.invoices.filter((i) => ['posted', 'partially_paid', 'paid', 'returned'].includes(i.status));
  const entriesBySource = new Map<string, number>();
  for (const e of ds.entries) {
    const key = `${e.sourceType}:${e.sourceId}`;
    entriesBySource.set(key, (entriesBySource.get(key) || 0) + 1);
  }
  // The invoice service posts its sales entry with sourceType "sales_invoice" (and a separate
  // "invoice_cogs" entry). Looking only for "invoice" reported every posted invoice as entry-less
  // on a live deployment - a false accusation on a client-facing page. Both names are accepted.
  const ENTRY_SOURCES = ['sales_invoice', 'invoice'];
  const hasEntry = (invoiceId: string) => ENTRY_SOURCES.some((source) => entriesBySource.get(`${source}:${invoiceId}`));
  const noEntry = posted.filter((i) => !hasEntry(i.id));
  out.push(issue('invoice_posted_without_entry', 'high', 'فاتورة مرحّلة بلا قيد', 'الفاتورة موجودة في الأستاذ العام؟ لا. أي رقم مبيعات بلا قيد لا يمكن مطابقته مع الميزان.', noEntry.map((i) => ({ id: i.id, label: `${i.number} · ${round(i.total)}` }))));

  // ---- payments ----------------------------------------------------------------------------
  const overPaid: QualityRecordRef[] = [];
  const payBeforeInvoice: QualityRecordRef[] = [];
  for (const p of ds.payments) {
    if (p.isCancelled) continue;
    const inv = invoiceById.get(p.invoiceId);
    if (!inv) continue;
    const paid = sum(ds.payments.filter((x) => x.invoiceId === p.invoiceId && !x.isCancelled).map((x) => cents(x.amount)));
    if (paid > cents(inv.total) + 1) overPaid.push({ id: p.id, label: `${inv.number} · مدفوع ${round(paid / 100)} من ${round(inv.total)}` });
    if (dayKey(p.date) < dayKey(inv.date)) payBeforeInvoice.push({ id: p.id, label: `${inv.number} · دفعة ${dayKey(p.date)} قبل ${dayKey(inv.date)}` });
  }
  out.push(issue('payment_exceeds_invoice', 'high', 'تحصيل أكبر من قيمة الفاتورة', 'الدفعة الزائدة تكسر رصيد العميل وتمنع إغلاق الفاتورة بشكل صحيح.', [...new Map(overPaid.map((r) => [r.label, r])).values()]));
  out.push(issue('payment_before_invoice', 'medium', 'تحصيل بتاريخ قبل الفاتورة', 'ترتيب زمني غير منطقي يفسد تحليل أيام التحصيل.', payBeforeInvoice));

  // ---- journal -----------------------------------------------------------------------------
  const unbalanced = ds.entries.filter((e) => e.status !== 'void' && cents(e.sumDebit) !== cents(e.sumCredit));
  out.push(issue('entry_unbalanced', 'high', 'قيد غير متوازن', 'المدين لا يساوي الدائن؛ هذا هو الشرط الأول للقيد المزدوج ولا يمكن أن يمر بدون إصلاح بشري.', unbalanced.map((e) => ({ id: e.id, label: `${e.number} · مدين ${round(e.sumDebit)} / دائن ${round(e.sumCredit)}` }))));

  const headMismatch = ds.entries.filter((e) => e.status !== 'void' && (cents(e.totalDebit) !== cents(e.sumDebit) || cents(e.totalCredit) !== cents(e.sumCredit)));
  out.push(issue('entry_header_mismatch', 'medium', 'إجمالي قيد لا يطابق سطوره', 'رأس القيد يخالف مجموع سطوره، وهو أثر تعديل مباشر على القاعدة.', headMismatch.map((e) => ({ id: e.id, label: `${e.number}` }))));

  const emptyEntries = ds.entries.filter((e) => e.status !== 'void' && e.lineCount < 2);
  out.push(issue('entry_without_two_lines', 'high', 'قيد بأقل من سطرين', 'القيد المزدوج يحتاج طرفين على الأقل.', emptyEntries.map((e) => ({ id: e.id, label: `${e.number} · ${e.lineCount} سطر` }))));

  const futureEntries = ds.entries.filter((e) => dayKey(e.date) > today);
  out.push(issue('entry_date_in_future', 'low', 'قيد بتاريخ مستقبلي', 'يظهر في تقارير فترة لم تحدث بعد.', futureEntries.map((e) => ({ id: e.id, label: `${e.number} · ${dayKey(e.date)}` }))));

  // ---- stock movements ---------------------------------------------------------------------
  const negativeBalances = ds.movements.filter((m) => Number(m.balanceAfter) < 0);
  out.push(issue('stock_negative_balance', 'high', 'حركة مخزون برصيد سالب', 'الرصيد بعد الحركة سالب، أي بيع بدون رصيد.', negativeBalances.map((m) => ({ id: m.id, label: `${productById.get(m.productId)?.sku ?? m.productId} · ${m.date} · ${m.balanceAfter}` }))));

  const returnedOverSold: QualityRecordRef[] = [];
  for (const l of ds.lines) {
    if (Number(l.returnedQty) > Number(l.quantity) + 0.0001) {
      returnedOverSold.push({ id: l.id, label: `${invoiceById.get(l.invoiceId)?.number ?? l.invoiceId} · مرتجع ${l.returnedQty} من ${l.quantity}` });
    }
  }
  out.push(issue('returned_more_than_sold', 'high', 'مرتجع أكبر من الكمية المبيعة', 'يخالف قاعدة عدم تجاوز المرتجع للكمية الأصلية.', returnedOverSold));

  const orphanLines = ds.lines.filter((l) => !productById.has(l.productId));
  out.push(issue('invoice_line_orphan_product', 'high', 'بند فاتورة لصنف غير موجود', 'الصنف محذوف أو غير موجود: تكلفة هذا البند غائبة عن الهامش.', orphanLines.map((l) => ({ id: l.id, label: `${invoiceById.get(l.invoiceId)?.number ?? l.invoiceId}` }))));

  // ---- value outliers ----------------------------------------------------------------------
  const priceOutliers: QualityRecordRef[] = [];
  const priceByProduct = new Map<string, number[]>();
  for (const l of ds.lines) {
    const list = priceByProduct.get(l.productId);
    if (list) list.push(Number(l.unitPrice));
    else priceByProduct.set(l.productId, [Number(l.unitPrice)]);
  }
  for (const [productId, prices] of priceByProduct) {
    if (prices.length < 5) continue;
    const med = median(prices);
    const q3 = quantile(prices, 0.75);
    const q1 = quantile(prices, 0.25);
    const highFence = q3 + 3 * (q3 - q1);
    for (const l of ds.lines.filter((x) => x.productId === productId)) {
      const price = Number(l.unitPrice);
      if (med > 0 && (price > Math.max(highFence, med * 3) || price < Math.max(0.01, med / 3))) {
        priceOutliers.push({ id: l.id, label: `${productById.get(productId)?.sku ?? productId} · سعر ${round(price)} مقابل وسيط ${round(med)}` });
      }
    }
  }
  out.push(issue('line_price_outlier', 'medium', 'سعر بند شاذ', 'سعر بعيد جداً عن وسيط نفس الصنف (أكثر من ٣ أضعاف أو أقل من الثلث): خطأ إدخال أو خصم غير مبرر.', priceOutliers));

  const qtyOutliers: QualityRecordRef[] = [];
  const qtyByProduct = new Map<string, number[]>();
  for (const l of ds.lines) {
    const list = qtyByProduct.get(l.productId);
    if (list) list.push(Number(l.quantity));
    else qtyByProduct.set(l.productId, [Number(l.quantity)]);
  }
  for (const [productId, qtys] of qtyByProduct) {
    if (qtys.length < 5) continue;
    const q3 = quantile(qtys, 0.75);
    const q1 = quantile(qtys, 0.25);
    const fence = q3 + 5 * (q3 - q1);
    for (const l of ds.lines.filter((x) => x.productId === productId)) {
      if (Number(l.quantity) > Math.max(fence, 1) && Number(l.quantity) > quantile(qtys, 0.99)) {
        qtyOutliers.push({ id: l.id, label: `${productById.get(productId)?.sku ?? productId} · كمية ${l.quantity}` });
      }
    }
  }
  out.push(issue('line_quantity_outlier', 'low', 'كمية بند شاذة', 'كمية أعلى بكثير من المعتاد لنفس الصنف: قد تكون طلباً حقيقياً أو خطأ إدخال.', qtyOutliers));

  // ---- referential integrity ---------------------------------------------------------------
  const missingCustomer = ds.invoices.filter((i) => !customerById.has(i.customerId));
  out.push(issue('invoice_orphan_customer', 'high', 'فاتورة لعميل غير موجود', 'العميل محذوف أو خارج الشركة: التقارير ستضع قيمته في بند مجهول.', missingCustomer.map((i) => ({ id: i.id, label: `${i.number}` }))));

  const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  return out.filter((x): x is QualityIssue => !!x).sort((a, b) => rank[a.severity] - rank[b.severity] || b.count - a.count || a.type.localeCompare(b.type));
}

export interface QualitySummary {
  checkedRecords: number;
  issues: number;
  problems: number;
  bySeverity: Record<Severity, number>;
  bySeverityRecords: Record<Severity, number>;
  fixable: number;
  score: number;
  clean: string[];
}

/** The checks that passed, so the report shows what was verified and not only what failed. */
export const QUALITY_CHECKS: { type: string; title: string; severity: Severity }[] = [
  { type: 'customer_duplicate_name', title: 'عملاء بنفس الاسم', severity: 'medium' },
  { type: 'customer_duplicate_phone', title: 'رقم هاتف مكرر', severity: 'high' },
  { type: 'customer_missing_phone', title: 'عميل بدون هاتف', severity: 'low' },
  { type: 'customer_missing_email', title: 'عميل بدون بريد', severity: 'low' },
  { type: 'customer_credit_limit_missing', title: 'عميل بلا حد ائتمان وعليه مستحقات', severity: 'medium' },
  { type: 'product_duplicate_sku', title: 'كود صنف مكرر', severity: 'high' },
  { type: 'product_duplicate_name', title: 'صنف باسم مكرر', severity: 'medium' },
  { type: 'product_missing_category', title: 'صنف بدون تصنيف', severity: 'medium' },
  { type: 'product_price_not_positive', title: 'سعر صنف غير موجب', severity: 'high' },
  { type: 'product_cost_missing', title: 'صنف بدون تكلفة', severity: 'medium' },
  { type: 'product_below_cost', title: 'صنف تحت التكلفة', severity: 'medium' },
  { type: 'product_reorder_missing', title: 'صنف بلا حد إعادة طلب', severity: 'low' },
  { type: 'product_negative_stock', title: 'رصيد سالب', severity: 'high' },
  { type: 'invoice_duplicate_number', title: 'رقم فاتورة مكرر', severity: 'high' },
  { type: 'invoice_total_mismatch', title: 'إجمالي لا يطابق البنود', severity: 'high' },
  { type: 'invoice_date_in_future', title: 'تاريخ مستقبلي', severity: 'medium' },
  { type: 'invoice_due_before_date', title: 'استحقاق قبل الإصدار', severity: 'medium' },
  { type: 'invoice_posted_without_entry', title: 'فاتورة مرحّلة بلا قيد', severity: 'high' },
  { type: 'invoice_orphan_customer', title: 'فاتورة بلا عميل', severity: 'high' },
  { type: 'payment_exceeds_invoice', title: 'تحصيل أكبر من الفاتورة', severity: 'high' },
  { type: 'payment_before_invoice', title: 'تحصيل قبل الفاتورة', severity: 'medium' },
  { type: 'entry_unbalanced', title: 'قيد غير متوازن', severity: 'high' },
  { type: 'entry_header_mismatch', title: 'رأس قيد لا يطابق سطوره', severity: 'medium' },
  { type: 'entry_without_two_lines', title: 'قيد بأقل من سطرين', severity: 'high' },
  { type: 'entry_date_in_future', title: 'قيد بتاريخ مستقبلي', severity: 'low' },
  { type: 'stock_negative_balance', title: 'حركة مخزون سالبة', severity: 'high' },
  { type: 'returned_more_than_sold', title: 'مرتجع أكبر من المبيع', severity: 'high' },
  { type: 'invoice_line_orphan_product', title: 'بند لصنف غير موجود', severity: 'high' },
  { type: 'line_price_outlier', title: 'سعر بند شاذ', severity: 'medium' },
  { type: 'line_quantity_outlier', title: 'كمية بند شاذة', severity: 'low' },
];

export function summariseQuality(issues: QualityIssue[], ds: QualityDataset): QualitySummary {
  const bySeverity: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  const bySeverityRecords: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  for (const i of issues) {
    bySeverity[i.severity] += 1;
    bySeverityRecords[i.severity] += i.count;
  }
  const checkedRecords = ds.customers.length + ds.products.length + ds.invoices.length + ds.lines.length + ds.payments.length + ds.entries.length + ds.movements.length;
  // A score a person can read: each KIND of problem costs 8 points when it is high, 3 when it is
  // medium and 1 when it is low, floored at 0. Counted by kind and not by finding, so splitting a
  // finding into one row per record cannot move the published score - the score describes the data,
  // not how the report chooses to lay it out.
  const severityRank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  const worstByType = new Map<string, Severity>();
  for (const i of issues) {
    const seen = worstByType.get(i.type);
    if (!seen || severityRank[i.severity] < severityRank[seen]) worstByType.set(i.type, i.severity);
  }
  let penalty = 0;
  for (const severity of worstByType.values()) penalty += severity === 'high' ? 8 : severity === 'medium' ? 3 : 1;
  const score = Math.max(0, 100 - penalty);
  const found = new Set(issues.map((i) => i.type));
  return {
    checkedRecords,
    issues: issues.length,
    problems: issues.reduce((s, i) => s + i.count, 0),
    bySeverity,
    bySeverityRecords,
    fixable: issues.filter((i) => i.fixable).reduce((s, i) => s + i.count, 0),
    score,
    clean: QUALITY_CHECKS.filter((c) => !found.has(c.type)).map((c) => c.type),
  };
}
