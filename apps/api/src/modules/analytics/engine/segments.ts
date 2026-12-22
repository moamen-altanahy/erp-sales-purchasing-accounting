/**
 * Segmentation and diagnostic analytics: ABC, RFM, collection priorities, true margin and
 * anomaly detection. Every function is pure and works on the facts AnalyticsService loads from
 * the read-only analytics views, so a metric can be tested without a database.
 */
import { clamp, daysBetween, groupBy, mean, median, pctChange, quantile, round, robustZ, sum, sumBy } from './metrics';

/** One posted sales line, net of tax, with the cost that was snapshotted when it was posted. */
export interface SaleLineFact {
  invoiceId: string;
  invoiceNumber: string;
  date: string;
  status: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  productId: string;
  productName: string;
  sku: string;
  category: string;
  quantity: number;
  unitPrice: number;
  /** line total minus its tax = the taxable amount after every discount on the line */
  net: number;
  tax: number;
  /** quantity x unit cost, snapshotted at posting time */
  cost: number;
  returnedQty: number;
  /** the part of the return that belongs to this line, net of tax */
  returnedNet: number;
  returnedCost: number;
}

export interface ReturnFact { id: string; invoiceId: string; date: string; customerId: string; net: number; tax: number; cost: number; quantity: number }
export interface PaymentFact { id: string; invoiceId: string; customerId: string; date: string; amount: number; isCancelled: boolean }
export interface InvoiceFact {
  id: string; number: string; customerId: string; date: string; dueDate: string; status: string;
  total: number; paidAmount: number; returnedAmount: number; taxTotal: number; net: number;
}
export interface ProductFact { id: string; sku: string; name: string; category: string; price: number; cost: number; stockQty: number; reorderLevel: number }
export interface CustomerFact { id: string; code: string; name: string; createdAt?: string }

export const netOf = (l: SaleLineFact): number => round(l.net - l.returnedNet, 2);
export const profitOf = (l: SaleLineFact): number => round(l.net - l.returnedNet - (l.cost - l.returnedCost), 2);
export const qtyOf = (l: SaleLineFact): number => round(l.quantity - l.returnedQty, 3);

export interface Totals {
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number | null;
  tax: number;
  returns: number;
  discounts: number;
  invoiceCount: number;
  customerCount: number;
  quantity: number;
}

export function totals(lines: SaleLineFact[]): Totals {
  const revenue = round(sumBy(lines, netOf), 2);
  const cost = round(sumBy(lines, (l) => l.cost - l.returnedCost), 2);
  const profit = round(revenue - cost, 2);
  return {
    revenue,
    cost,
    profit,
    marginPct: revenue === 0 ? null : round((profit / revenue) * 100, 2),
    tax: round(sumBy(lines, (l) => l.tax), 2),
    returns: round(sumBy(lines, (l) => l.returnedNet), 2),
    discounts: round(sumBy(lines, (l) => Math.max(0, l.quantity * l.unitPrice - l.net)), 2),
    invoiceCount: new Set(lines.map((l) => l.invoiceId)).size,
    customerCount: new Set(lines.map((l) => l.customerId)).size,
    quantity: round(sumBy(lines, qtyOf), 3),
  };
}

export interface PeriodComparison {
  current: Totals;
  previous: Totals;
  change: Record<string, number | null>;
  /** false when the previous window is too thin for a percentage to mean anything */
  comparable: boolean;
  reason: string | null;
}

/** Below this many invoices in the previous window, a percentage change is noise, not information. */
export const MIN_COMPARISON_INVOICES = 3;

export function compareTotals(current: SaleLineFact[], previous: SaleLineFact[]): PeriodComparison {
  const c = totals(current);
  const p = totals(previous);
  // A previous window holding one invoice turns a real doubling into "+98,668%". The dashboard showed
  // exactly that on staging: 123,460 against 125. A number like that reads as a broken page, so when
  // the base is too thin the change is reported as null and the reason is carried instead.
  const comparable = p.invoiceCount >= MIN_COMPARISON_INVOICES && p.revenue > 0;
  const ch = (cur: number, prev: number) => (comparable ? pctChange(cur, prev) : null);
  return {
    current: c,
    previous: p,
    change: {
      revenue: ch(c.revenue, p.revenue),
      profit: ch(c.profit, p.profit),
      marginPct: !comparable || p.marginPct === null || c.marginPct === null ? null : round(c.marginPct - p.marginPct, 2),
      invoiceCount: ch(c.invoiceCount, p.invoiceCount),
      customerCount: ch(c.customerCount, p.customerCount),
      quantity: ch(c.quantity, p.quantity),
    },
    comparable,
    reason: comparable
      ? null
      : `الفترة السابقة تحتوي ${p.invoiceCount} فاتورة بقيمة ${round(p.revenue, 2)} فقط: قاعدة أصغر من أن تعطي نسبة تغير ذات معنى، فلم تُحسب`,
  };
}

// ---------------------------------------------------------------------------------------------
// ABC
// ---------------------------------------------------------------------------------------------
export type AbcBasis = 'revenue' | 'profit' | 'movement';

export interface AbcRow {
  key: string;
  label: string;
  extra?: string;
  value: number;
  sharePct: number;
  cumulativePct: number;
  class: 'A' | 'B' | 'C';
  quantity: number;
}

/**
 * Classic Pareto classification: A covers the first 80% of the total, B up to 95%, C the rest.
 * Ties are broken by value so the same data always yields the same classes.
 */
export function abc(rows: { key: string; label: string; extra?: string; value: number; quantity?: number }[], basis: AbcBasis): { basis: AbcBasis; rows: AbcRow[]; summary: Record<'A' | 'B' | 'C', { items: number; value: number; sharePct: number }> } {
  const clean = rows.map((r) => ({ ...r, value: round(Math.max(0, r.value), 2), quantity: r.quantity ?? 0 })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const total = sum(clean.map((r) => r.value));
  let running = 0;
  const out: AbcRow[] = clean.map((r) => {
    running += r.value;
    const share = total > 0 ? (r.value / total) * 100 : 0;
    const cumulative = total > 0 ? (running / total) * 100 : 0;
    const cls: 'A' | 'B' | 'C' = cumulative <= 80 + 1e-9 ? 'A' : cumulative <= 95 + 1e-9 ? 'B' : 'C';
    return { key: r.key, label: r.label, extra: r.extra, value: r.value, quantity: r.quantity, sharePct: round(share, 2), cumulativePct: round(cumulative, 2), class: cls };
  });
  const summary = { A: { items: 0, value: 0, sharePct: 0 }, B: { items: 0, value: 0, sharePct: 0 }, C: { items: 0, value: 0, sharePct: 0 } };
  for (const r of out) {
    summary[r.class].items += 1;
    summary[r.class].value = round(summary[r.class].value + r.value, 2);
  }
  for (const k of ['A', 'B', 'C'] as const) summary[k].sharePct = total > 0 ? round((summary[k].value / total) * 100, 2) : 0;
  return { basis, rows: out, summary };
}

export function abcByProduct(lines: SaleLineFact[], basis: AbcBasis): ReturnType<typeof abc> {
  const groups = groupBy(lines, (l) => l.productId);
  const rows = [...groups.entries()].map(([productId, list]) => ({
    key: productId,
    label: list[0].productName,
    extra: `${list[0].sku} · ${list[0].category || 'غير مصنف'}`,
    value: basis === 'revenue' ? sumBy(list, netOf) : basis === 'profit' ? sumBy(list, profitOf) : sumBy(list, qtyOf),
    quantity: sumBy(list, qtyOf),
  }));
  return abc(rows, basis);
}

// ---------------------------------------------------------------------------------------------
// RFM
// ---------------------------------------------------------------------------------------------
export interface RfmRow {
  customerId: string;
  customerCode: string;
  customerName: string;
  recencyDays: number;
  frequency: number;
  monetary: number;
  r: number;
  f: number;
  m: number;
  score: number;
  segment: string;
  action: string;
}

const RFM_SEGMENTS: { match: (r: number, f: number, m?: number) => boolean; name: string; action: string }[] = [
  { match: (r, f) => r >= 4 && f >= 4, name: 'أبطال', action: 'حافظ عليهم: خدمة مميزة وأولوية في المخزون' },
  { match: (r, f) => r >= 3 && f >= 4, name: 'مخلصون', action: 'بيع متقاطع لأصناف جديدة' },
  { match: (r, f) => r <= 2 && f >= 4, name: 'في خطر', action: 'اتصال شخصي الآن قبل أن يتحول لمنافس' },
  { match: (r, f) => r <= 2 && f >= 2, name: 'يحتاج استعادة', action: 'عرض استعادة برسالة قصيرة' },
  { match: (r, f) => r >= 4 && f <= 2, name: 'واعدون', action: 'زيادة تكرار الشراء بعرض ثانٍ' },
  { match: (r) => r <= 1, name: 'خاملون', action: 'حملة إعادة تنشيط أو استبعاد من القائمة البريدية' },
  { match: () => true, name: 'عاديون', action: 'متابعة دورية' },
];

/** Quintile score 1..5 by rank, so equal data always lands in the same bucket. */
function quintileScores(values: number[], higherIsBetter: boolean): Map<number, number> {
  const unique = [...new Set(values)].sort((a, b) => a - b);
  const map = new Map<number, number>();
  unique.forEach((v, idx) => {
    const pct = unique.length === 1 ? 1 : idx / (unique.length - 1);
    const score = higherIsBetter ? 1 + Math.round(pct * 4) : 5 - Math.round(pct * 4);
    map.set(v, clamp(score, 1, 5));
  });
  return map;
}

export function rfm(lines: SaleLineFact[], asOf: string, customers: CustomerFact[] = []): { rows: RfmRow[]; summary: Record<string, number>; asOf: string } {
  const byCustomer = groupBy(lines, (l) => l.customerId);
  const nameById = new Map(customers.map((c) => [c.id, c]));
  const base = [...byCustomer.entries()].map(([customerId, list]) => ({
    customerId,
    customerCode: list[0].customerCode || nameById.get(customerId)?.code || '',
    customerName: list[0].customerName || nameById.get(customerId)?.name || customerId,
    recencyDays: Math.max(0, Math.min(...list.map((l) => daysBetween(l.date, asOf)))),
    frequency: new Set(list.map((l) => l.invoiceId)).size,
    monetary: round(sumBy(list, netOf), 2),
  }));
  const rMap = quintileScores(base.map((b) => b.recencyDays), false);
  const fMap = quintileScores(base.map((b) => b.frequency), true);
  const mMap = quintileScores(base.map((b) => b.monetary), true);
  const rows: RfmRow[] = base.map((b) => {
    const r = rMap.get(b.recencyDays) ?? 3;
    const f = fMap.get(b.frequency) ?? 3;
    const m = mMap.get(b.monetary) ?? 3;
    const seg = RFM_SEGMENTS.find((s) => s.match(r, f, m))!;
    return { ...b, r, f, m, score: r + f + m, segment: seg.name, action: seg.action };
  }).sort((a, b) => b.score - a.score || b.monetary - a.monetary);
  const summary: Record<string, number> = {};
  for (const row of rows) summary[row.segment] = (summary[row.segment] || 0) + 1;
  return { rows, summary, asOf };
}

// ---------------------------------------------------------------------------------------------
// Collections: aging, late payment, priorities
// ---------------------------------------------------------------------------------------------
export interface AgingBucket { key: string; label: string; invoices: number; amount: number }

export function aging(invoices: InvoiceFact[], asOf: string): { buckets: AgingBucket[]; open: InvoiceFact[]; totalOpen: number; overdue: number; overdueCount: number } {
  const open = invoices.filter((i) => ['posted', 'partially_paid'].includes(i.status));
  const rows = open.map((i) => ({ inv: i, outstanding: round(i.total - i.paidAmount - i.returnedAmount, 2), daysLate: daysBetween(i.dueDate || i.date, asOf) }));
  const buckets: AgingBucket[] = [
    { key: 'not_due', label: 'غير مستحق', invoices: 0, amount: 0 },
    { key: 'd1_30', label: 'متأخر ١-٣٠ يوم', invoices: 0, amount: 0 },
    { key: 'd31_60', label: 'متأخر ٣١-٦٠ يوم', invoices: 0, amount: 0 },
    { key: 'd61_90', label: 'متأخر ٦١-٩٠ يوم', invoices: 0, amount: 0 },
    { key: 'd90_plus', label: 'أكثر من ٩٠ يوم', invoices: 0, amount: 0 },
  ];
  for (const r of rows) {
    const b = r.daysLate <= 0 ? buckets[0] : r.daysLate <= 30 ? buckets[1] : r.daysLate <= 60 ? buckets[2] : r.daysLate <= 90 ? buckets[3] : buckets[4];
    b.invoices += 1;
    b.amount = round(b.amount + r.outstanding, 2);
  }
  return {
    buckets,
    open,
    totalOpen: round(sum(rows.map((r) => r.outstanding)), 2),
    overdue: round(sum(rows.filter((r) => r.daysLate > 0).map((r) => r.outstanding)), 2),
    overdueCount: rows.filter((r) => r.daysLate > 0).length,
  };
}

export interface CollectionPriority {
  customerId: string;
  customerCode: string;
  customerName: string;
  outstanding: number;
  overdue: number;
  overdueInvoices: number;
  oldestDaysLate: number;
  avgDaysLate: number;
  /** 0..100: how much of the company's overdue cash this customer is worth chasing first */
  score: number;
  reason: string;
}

/**
 * Priority = money at risk x age. Both parts are shown, so the ranking can be argued with:
 * an old small balance and a fresh large one do not rank the same.
 */
export function collectionPriorities(invoices: InvoiceFact[], asOf: string, customers: CustomerFact[] = []): CollectionPriority[] {
  const names = new Map(customers.map((c) => [c.id, c]));
  const open = invoices.filter((i) => ['posted', 'partially_paid'].includes(i.status));
  const groups = groupBy(open, (i) => i.customerId);
  const rows = [...groups.entries()].map(([customerId, list]) => {
    const detail = list.map((i) => ({ outstanding: round(i.total - i.paidAmount - i.returnedAmount, 2), daysLate: daysBetween(i.dueDate || i.date, asOf) }));
    const overdueDetail = detail.filter((d) => d.daysLate > 0);
    return {
      customerId,
      customerCode: names.get(customerId)?.code || '',
      customerName: names.get(customerId)?.name || list[0].number,
      outstanding: round(sum(detail.map((d) => d.outstanding)), 2),
      overdue: round(sum(overdueDetail.map((d) => d.outstanding)), 2),
      overdueInvoices: overdueDetail.length,
      oldestDaysLate: overdueDetail.length ? Math.max(...overdueDetail.map((d) => d.daysLate)) : 0,
      avgDaysLate: overdueDetail.length ? round(mean(overdueDetail.map((d) => d.daysLate)), 1) : 0,
    };
  });
  const maxOverdue = Math.max(1, ...rows.map((r) => r.overdue));
  const maxAge = Math.max(1, ...rows.map((r) => r.oldestDaysLate));
  return rows
    .map((r) => {
      const money = (r.overdue / maxOverdue) * 100;
      const age = (r.oldestDaysLate / maxAge) * 100;
      const score = round(r.overdue > 0 ? clamp(0.6 * money + 0.4 * age, 0, 100) : 0, 1);
      const reason = r.overdue > 0
        ? `${r.overdueInvoices} فاتورة متأخرة بقيمة ${r.overdue} وأقدمها متأخر ${r.oldestDaysLate} يوم`
        : `مستحق ${r.outstanding} لم يحن موعده بعد`;
      return { ...r, score, reason };
    })
    .sort((a, b) => b.score - a.score || b.overdue - a.overdue);
}

// ---------------------------------------------------------------------------------------------
// True margin
// ---------------------------------------------------------------------------------------------
export interface MarginRow {
  key: string;
  label: string;
  extra?: string;
  gross: number;
  discount: number;
  returns: number;
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number | null;
}

export function marginBy(lines: SaleLineFact[], dimension: 'product' | 'customer' | 'category'): MarginRow[] {
  const groups = groupBy(lines, (l) => (dimension === 'product' ? l.productId : dimension === 'customer' ? l.customerId : l.category || 'غير مصنف'));
  return [...groups.entries()]
    .map(([key, list]) => {
      const gross = round(sumBy(list, (l) => l.quantity * l.unitPrice), 2);
      const revenue = round(sumBy(list, netOf), 2);
      const cost = round(sumBy(list, (l) => l.cost - l.returnedCost), 2);
      const profit = round(revenue - cost, 2);
      return {
        key,
        label: dimension === 'product' ? list[0].productName : dimension === 'customer' ? list[0].customerName : key,
        extra: dimension === 'product' ? list[0].sku : undefined,
        gross,
        discount: round(gross - revenue - sumBy(list, (l) => l.returnedNet), 2),
        returns: round(sumBy(list, (l) => l.returnedNet), 2),
        revenue,
        cost,
        profit,
        marginPct: revenue === 0 ? null : round((profit / revenue) * 100, 2),
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

// ---------------------------------------------------------------------------------------------
// Purchases and stock movement
// ---------------------------------------------------------------------------------------------
export interface PurchaseFact { id: string; number: string; supplierId: string; supplierName: string; date: string; total: number; net: number; tax: number }
export interface PurchaseLineFact { purchaseId: string; date: string; supplierId: string; supplierName: string; productId: string; sku: string; productName: string; category: string; quantity: number; net: number }

export interface PurchasesReport {
  empty: boolean;
  reason: string | null;
  totals: { purchases: number; net: number; tax: number; invoices: number; suppliers: number; items: number; averageInvoice: number };
  series: { key: string; purchases: number; invoices: number }[];
  bySupplier: { supplierId: string; name: string; purchases: number; invoices: number; sharePct: number }[];
  byCategory: { category: string; purchases: number; quantity: number; sharePct: number }[];
  topItems: { productId: string; name: string; sku: string; quantity: number; purchases: number }[];
  note: string;
}

/**
 * Purchases for a period, in the same shape the sales side uses, so the two dashboards read alike.
 * A period with no posted purchase invoices returns empty:true with the reason instead of zeros that
 * look like a business that buys nothing.
 */
export function purchasesReport(input: { invoices: PurchaseFact[]; lines: PurchaseLineFact[]; bucket: (day: string) => string; from: string; to: string }): PurchasesReport {
  const { invoices, lines } = input;
  const total = round(sumBy(invoices, (i) => i.net), 2);
  const byKey = new Map<string, { purchases: number; invoices: Set<string> }>();
  for (const inv of invoices) {
    const key = input.bucket(inv.date);
    const row = byKey.get(key) || { purchases: 0, invoices: new Set<string>() };
    row.purchases = round(row.purchases + inv.net, 2);
    row.invoices.add(inv.id);
    byKey.set(key, row);
  }
  const supplierMap = new Map<string, { name: string; purchases: number; invoices: Set<string> }>();
  for (const inv of invoices) {
    const row = supplierMap.get(inv.supplierId) || { name: inv.supplierName, purchases: 0, invoices: new Set<string>() };
    row.purchases = round(row.purchases + inv.net, 2);
    row.invoices.add(inv.id);
    supplierMap.set(inv.supplierId, row);
  }
  const categoryMap = new Map<string, { purchases: number; quantity: number }>();
  for (const line of lines) {
    const row = categoryMap.get(line.category) || { purchases: 0, quantity: 0 };
    row.purchases = round(row.purchases + line.net, 2);
    row.quantity = round(row.quantity + line.quantity, 3);
    categoryMap.set(line.category, row);
  }
  const itemMap = new Map<string, { name: string; sku: string; quantity: number; purchases: number }>();
  for (const line of lines) {
    const row = itemMap.get(line.productId) || { name: line.productName, sku: line.sku, quantity: 0, purchases: 0 };
    row.quantity = round(row.quantity + line.quantity, 3);
    row.purchases = round(row.purchases + line.net, 2);
    itemMap.set(line.productId, row);
  }
  const empty = invoices.length === 0;
  return {
    empty,
    reason: empty ? `لا توجد فواتير شراء مرحّلة بين ${input.from} و${input.to}: لا شيء لعرضه، ولم يُختلق رقم` : null,
    totals: {
      purchases: total,
      net: total,
      tax: round(sumBy(invoices, (i) => i.tax), 2),
      invoices: invoices.length,
      suppliers: supplierMap.size,
      items: itemMap.size,
      averageInvoice: invoices.length ? round(total / invoices.length, 2) : 0,
    },
    series: [...byKey.entries()].map(([key, row]) => ({ key, purchases: row.purchases, invoices: row.invoices.size })).sort((a, b) => a.key.localeCompare(b.key)),
    bySupplier: [...supplierMap.entries()]
      .map(([supplierId, row]) => ({ supplierId, name: row.name, purchases: row.purchases, invoices: row.invoices.size, sharePct: total > 0 ? round((row.purchases / total) * 100, 2) : 0 }))
      .sort((a, b) => b.purchases - a.purchases),
    byCategory: [...categoryMap.entries()]
      .map(([category, row]) => ({ category, purchases: row.purchases, quantity: row.quantity, sharePct: total > 0 ? round((row.purchases / total) * 100, 2) : 0 }))
      .sort((a, b) => b.purchases - a.purchases),
    topItems: [...itemMap.entries()].map(([productId, row]) => ({ productId, ...row })).sort((a, b) => b.purchases - a.purchases).slice(0, 25),
    note: 'المشتريات هنا قيمة فواتير الشراء المرحّلة بدون ضريبة، مسندة إلى المورد والتصنيف والصنف من بنود الفاتورة.',
  };
}

export interface MovementPoint { key: string; inbound: number; outbound: number; net: number }

/** Weekly stock movement: what came in, what went out, and the net, from the movement rows only. */
export function stockMovementSeries(movements: { date: string; quantity: number }[], bucket: (day: string) => string): MovementPoint[] {
  const map = new Map<string, { inbound: number; outbound: number }>();
  for (const m of movements) {
    const key = bucket(m.date);
    const row = map.get(key) || { inbound: 0, outbound: 0 };
    if (m.quantity >= 0) row.inbound = round(row.inbound + m.quantity, 3);
    else row.outbound = round(row.outbound + Math.abs(m.quantity), 3);
    map.set(key, row);
  }
  return [...map.entries()]
    .map(([key, row]) => ({ key, inbound: row.inbound, outbound: row.outbound, net: round(row.inbound - row.outbound, 3) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

// ---------------------------------------------------------------------------------------------
// Anomalies
// ---------------------------------------------------------------------------------------------
export type AnomalyKind = 'sales_day' | 'price' | 'quantity' | 'collection';

export interface Anomaly {
  kind: AnomalyKind;
  severity: 'high' | 'medium' | 'low';
  date: string;
  refId: string;
  label: string;
  value: number;
  expected: number;
  deviation: number;
  reason: string;
}

/**
 * Anomalies are reported with the number that triggered them and what was expected, so a person
 * can accept or reject the flag without re-running the maths.
 */
export function detectAnomalies(input: {
  dailyRevenue: { date: string; value: number }[];
  lines: SaleLineFact[];
  payments: PaymentFact[];
  zThreshold?: number;
}): Anomaly[] {
  const zThreshold = input.zThreshold ?? 3.5;
  const out: Anomaly[] = [];

  // 1. A day whose revenue is far from the usual day (robust median/MAD, so one wild day cannot hide itself).
  const values = input.dailyRevenue.map((d) => d.value);
  if (values.length >= 14) {
    const med = median(values);
    for (const d of input.dailyRevenue) {
      if (d.value <= 0) continue;
      const z = robustZ(d.value, values);
      if (Math.abs(z) >= zThreshold) {
        out.push({
          kind: 'sales_day', severity: Math.abs(z) >= 6 ? 'high' : 'medium', date: d.date, refId: d.date,
          label: `مبيعات يوم ${d.date}`, value: round(d.value, 2), expected: round(med, 2), deviation: round(z, 2),
          reason: z > 0 ? `اليوم أعلى من المعتاد (${round(d.value, 2)} مقابل وسيط ${round(med, 2)}) بانحراف ${round(z, 2)}` : `اليوم أقل من المعتاد (${round(d.value, 2)} مقابل وسيط ${round(med, 2)}) بانحراف ${round(z, 2)}`,
        });
      }
    }
  }

  // 2. A line sold at a price far from what that product normally sells for.
  const byProduct = groupBy(input.lines, (l) => l.productId);
  for (const [productId, list] of byProduct) {
    if (list.length < 8) continue;
    const prices = list.map((l) => l.unitPrice);
    const med = median(prices);
    const q1 = quantile(prices, 0.25);
    const q3 = quantile(prices, 0.75);
    const iqr = q3 - q1;
    const high = q3 + 3 * iqr;
    const low = Math.max(0.01, q1 - 3 * iqr);
    for (const l of list) {
      if (med <= 0) continue;
      if (l.unitPrice > high || l.unitPrice < low) {
        out.push({
          kind: 'price', severity: 'medium', date: l.date, refId: l.invoiceId,
          label: `${l.productName} في ${l.invoiceNumber}`, value: round(l.unitPrice, 2), expected: round(med, 2),
          deviation: round(((l.unitPrice - med) / med) * 100, 1),
          reason: `سعر ${round(l.unitPrice, 2)} مقابل وسيط ${round(med, 2)} لنفس الصنف (${productId === l.productId ? l.sku : ''})`,
        });
      }
    }
  }

  // 3. A quantity far above what that product normally moves.
  for (const [, list] of byProduct) {
    if (list.length < 8) continue;
    const qtys = list.map((l) => l.quantity);
    const p99 = quantile(qtys, 0.99);
    const med = median(qtys);
    for (const l of list) {
      if (l.quantity > Math.max(p99, med * 10) && l.quantity > 1) {
        out.push({
          kind: 'quantity', severity: 'low', date: l.date, refId: l.invoiceId,
          label: `${l.productName} في ${l.invoiceNumber}`, value: round(l.quantity, 3), expected: round(med, 3),
          deviation: round(((l.quantity - med) / Math.max(med, 1)) * 100, 1),
          reason: `كمية ${round(l.quantity, 3)} مقابل وسيط ${round(med, 3)} لنفس الصنف`,
        });
      }
    }
  }

  // 4. A collection far larger than the usual collection of that customer.
  const byCustomer = groupBy(input.payments.filter((p) => !p.isCancelled), (p) => p.customerId);
  for (const [, list] of byCustomer) {
    if (list.length < 6) continue;
    const amounts = list.map((p) => p.amount);
    const med = median(amounts);
    for (const p of list) {
      if (med > 0 && p.amount > med * 5) {
        out.push({
          kind: 'collection', severity: 'low', date: p.date, refId: p.id,
          label: `تحصيل ${round(p.amount, 2)}`, value: round(p.amount, 2), expected: round(med, 2),
          deviation: round((p.amount / med - 1) * 100, 1),
          reason: `الدفعة أكبر خمس مرات من وسيط تحصيلات نفس العميل (${round(med, 2)})`,
        });
      }
    }
  }

  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || Math.abs(b.deviation) - Math.abs(a.deviation)).slice(0, 200);
}
