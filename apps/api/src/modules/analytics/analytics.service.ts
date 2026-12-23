import { BadRequestException, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import Redis from 'ioredis';
import { REDIS } from '../../database/database.module';
import { CoreService } from '../core/core.service';
import { ANALYTICS_VIEWS_SQL } from './analytics.views';
import {
  SaleLineFact, ReturnFact, PaymentFact, InvoiceFact, ProductFact, CustomerFact,
  Totals, abcByProduct, abc, AbcBasis, aging, collectionPriorities, compareTotals, detectAnomalies,
  marginBy, rfm, totals, purchasesReport, stockMovementSeries, PurchaseFact, PurchaseLineFact,
} from './engine/segments';
import {
  QualityDataset, QualityIssue, QualitySummary, QualityCustomer, QualityProduct, QualityInvoice,
  QualityLine, QualityPayment, QualityEntry, QualityMovement, QualityReturn,
  runQualityChecks, summariseQuality,
} from './engine/quality';
import { addDays, dayKey, daysBetween, groupBy, mean, pctChange, round, sum, sumBy } from './engine/metrics';
import {
  DemandForecast, Point, companyHazard, demandForecast,
  expectedCollections, isoWeekStart, stockoutRisk, weeklySeries,
} from './engine/forecast';
import { LateInvoice, LateModel, trainLatePaymentModel } from './engine/late-payment';
import { Sheet, toCsv, toSpreadsheetXml } from './engine/export';
import { METRIC_CATALOG } from './metrics-catalog';

export interface Range { from: string; to: string }
export interface AnalyticsFilters { customerId?: string; productId?: string; category?: string; supplierId?: string }
type User = { id: string; companyId: string; fullName?: string };

const isoDay = (d: Date) => dayKey(d);
const daysAgo = (n: number) => isoDay(new Date(Date.now() - n * 86400000));

@Injectable()
export class AnalyticsService implements OnModuleInit {
  private readonly logger = new Logger('Analytics');
  private viewsReady = false;

  constructor(private ds: DataSource, @Inject(REDIS) private redis: Redis, private core: CoreService) {}

  /**
   * The views are created on boot and by a migration. Both paths are idempotent, so a database that
   * predates this module gets the layer without a manual step and a failure here never stops the
   * application from serving the rest of the ERP.
   */
  async onModuleInit() {
    await this.ensureViews();
  }

  async ensureViews(): Promise<{ ok: boolean; failed: string[] }> {
    const failed: string[] = [];
    for (const sql of ANALYTICS_VIEWS_SQL) {
      try {
        await this.ds.query(sql);
      } catch (e: any) {
        failed.push(`${sql.split('\n')[0].slice(0, 80)}: ${e.message}`);
      }
    }
    this.viewsReady = failed.length === 0;
    if (failed.length) this.logger.warn(`analytics views incomplete: ${failed.join(' | ')}`);
    return { ok: failed.length === 0, failed };
  }

  // -------------------------------------------------------------------------------------------
  // plumbing
  // -------------------------------------------------------------------------------------------
  private async cached<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
    // ANALYTICS_CACHE=off is for tests and for a one-off check after a manual data change: it makes
    // every call read the database, so a test never sees a response produced before its own fixture.
    if (String(process.env.ANALYTICS_CACHE || '').toLowerCase() === 'off') return fn();
    try {
      const hit = await this.redis.get(key);
      if (hit) return JSON.parse(hit) as T;
    } catch {
      // a cache that is down is not an error: the query below is the source of truth
    }
    const value = await fn();
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      /* ignore */
    }
    return value;
  }

  private range(query: { from?: string; to?: string }, fallbackDays = 90): Range {
    const to = query.to ? dayKey(query.to) : isoDay(new Date());
    const from = query.from ? dayKey(query.from) : addDays(to, -fallbackDays + 1);
    if (from > to) throw new BadRequestException('تاريخ البداية بعد تاريخ النهاية');
    return { from, to };
  }

  /** The window of the same length immediately before `from`, so a comparison is like for like. */
  private previousRange(range: Range): Range {
    const len = Math.max(1, daysBetween(range.from, range.to) + 1);
    return { from: addDays(range.from, -len), to: addDays(range.from, -1) };
  }

  private async loadSalesLines(companyId: string, range: Range, filters: AnalyticsFilters = {}): Promise<SaleLineFact[]> {
    const params: any[] = [companyId, range.from, range.to];
    let where = `company_id = $1 AND date >= $2 AND date <= $3`;
    if (filters.customerId) { params.push(filters.customerId); where += ` AND customer_id = $${params.length}`; }
    if (filters.productId) { params.push(filters.productId); where += ` AND product_id = $${params.length}`; }
    if (filters.category) { params.push(filters.category); where += ` AND category = $${params.length}`; }
    const rows = await this.ds.query(
      `SELECT invoice_id, invoice_number, date, status, customer_id, customer_code, customer_name,
              product_id, sku, product_name, category, quantity, unit_price, unit_cost, net, tax, cost,
              returned_qty, returned_net, returned_cost
       FROM analytics.v_sales_lines WHERE ${where} ORDER BY date`,
      params,
    );
    return rows.map((r: any) => ({
      invoiceId: r.invoice_id, invoiceNumber: r.invoice_number, date: dayKey(r.date), status: r.status,
      customerId: r.customer_id, customerCode: r.customer_code || '', customerName: r.customer_name || '',
      productId: r.product_id, productName: r.product_name || 'صنف محذوف', sku: r.sku || '',
      category: r.category || 'غير مصنف',
      quantity: Number(r.quantity), unitPrice: Number(r.unit_price), unitCost: Number(r.unit_cost),
      net: Number(r.net), tax: Number(r.tax), cost: Number(r.cost),
      returnedQty: Number(r.returned_qty), returnedNet: Number(r.returned_net), returnedCost: Number(r.returned_cost),
    }));
  }

  private async loadInvoices(companyId: string, range?: Range, openOnly = false): Promise<InvoiceFact[]> {
    const params: any[] = [companyId];
    let where = 'company_id = $1';
    if (range) { params.push(range.from, range.to); where += ` AND date >= $2 AND date <= $3`; }
    if (openOnly) where += ` AND status IN ('posted','partially_paid')`;
    const rows = await this.ds.query(
      `SELECT id, number, customer_id, date, due_date, status, total, paid_amount, returned_amount, tax_total, net_total
       FROM analytics.v_invoices WHERE ${where} ORDER BY date`,
      params,
    );
    return rows.map((r: any) => ({
      id: r.id, number: r.number, customerId: r.customer_id, date: dayKey(r.date), dueDate: dayKey(r.due_date || r.date),
      status: r.status, total: Number(r.total), paidAmount: Number(r.paid_amount), returnedAmount: Number(r.returned_amount),
      taxTotal: Number(r.tax_total), net: Number(r.net_total),
    }));
  }

  private async loadPayments(companyId: string, range?: Range): Promise<PaymentFact[]> {
    const params: any[] = [companyId];
    let where = 'company_id = $1';
    if (range) { params.push(range.from, range.to); where += ` AND date >= $2 AND date <= $3`; }
    const rows = await this.ds.query(`SELECT id, invoice_id, customer_id, date, amount, is_cancelled FROM analytics.v_payments WHERE ${where}`, params);
    return rows.map((r: any) => ({ id: r.id, invoiceId: r.invoice_id, customerId: r.customer_id, date: dayKey(r.date), amount: Number(r.amount), isCancelled: !!r.is_cancelled }));
  }

  private async loadProducts(companyId: string): Promise<ProductFact[]> {
    const rows = await this.ds.query(
      `SELECT id, sku, name, category, price, cost, stock_qty, reorder_level FROM analytics.v_products WHERE company_id = $1 AND is_active IS NOT FALSE`,
      [companyId],
    );
    return rows.map((r: any) => ({ id: r.id, sku: r.sku, name: r.name, category: r.category, price: Number(r.price), cost: Number(r.cost), stockQty: Number(r.stock_qty), reorderLevel: Number(r.reorder_level) }));
  }

  private async loadCustomers(companyId: string): Promise<CustomerFact[]> {
    const rows = await this.ds.query(`SELECT id, code, name, created_at FROM analytics.v_customers WHERE company_id = $1`, [companyId]);
    return rows.map((r: any) => ({ id: r.id, code: r.code, name: r.name, createdAt: r.created_at ? dayKey(r.created_at) : undefined }));
  }

  // -------------------------------------------------------------------------------------------
  // 1. Overview and trends
  // -------------------------------------------------------------------------------------------
  async overview(companyId: string, query: { from?: string; to?: string } & AnalyticsFilters) {
    const started = Date.now();
    const range = this.range(query);
    const prev = this.previousRange(range);
    return this.cached(`analytics:${companyId}:overview:${range.from}:${range.to}:${query.customerId || ''}:${query.category || ''}`, 120, async () => {
      const [lines, previous, payments, invoices, products] = await Promise.all([
        this.loadSalesLines(companyId, range, query),
        this.loadSalesLines(companyId, prev, query),
        this.loadPayments(companyId, range),
        this.loadInvoices(companyId, undefined, true),
        this.loadProducts(companyId),
      ]);
      const cmp = compareTotals(lines, previous);
      const dailyRows = await this.ds.query(
        `SELECT day, net::float AS net, cost::float AS cost, invoices::int AS invoices
         FROM analytics.v_daily_sales WHERE company_id = $1 AND day >= $2 AND day <= $3 ORDER BY day`,
        [companyId, range.from, range.to],
      );
      const series = dailyRows.map((r: any) => ({ date: dayKey(r.day), revenue: round(Number(r.net), 2), profit: round(Number(r.net) - Number(r.cost), 2), invoices: Number(r.invoices) }));
      const byProduct = groupBy(lines, (l) => l.productId);
      const productRows = [...byProduct.entries()].map(([id, list]) => {
        const revenue = round(sumBy(list, (l) => l.net - l.returnedNet), 2);
        const cost = round(sumBy(list, (l) => l.cost - l.returnedCost), 2);
        return { productId: id, name: list[0].productName, sku: list[0].sku, revenue, profit: round(revenue - cost, 2), marginPct: revenue ? round(((revenue - cost) / revenue) * 100, 1) : null, quantity: round(sumBy(list, (l) => l.quantity - l.returnedQty), 2) };
      }).sort((a, b) => b.revenue - a.revenue);
      const byCustomer = groupBy(lines, (l) => l.customerId);
      const customerRows = [...byCustomer.entries()].map(([id, list]) => {
        const revenue = round(sumBy(list, (l) => l.net - l.returnedNet), 2);
        const cost = round(sumBy(list, (l) => l.cost - l.returnedCost), 2);
        return { customerId: id, name: list[0].customerName, code: list[0].customerCode, revenue, profit: round(revenue - cost, 2), invoices: new Set(list.map((l) => l.invoiceId)).size };
      }).sort((a, b) => b.revenue - a.revenue);
      const age = aging(invoices, range.to);
      const stockValue = round(sumBy(products, (p) => p.stockQty * p.cost), 2);
      const lowStock = products.filter((p) => p.stockQty <= p.reorderLevel).length;
      const collections = round(sumBy(payments.filter((p) => !p.isCancelled), (p) => p.amount), 2);
      const purchaseRows = await this.ds.query(
        `SELECT COALESCE(SUM(total), 0)::float AS total, COUNT(*)::int AS count FROM analytics.v_purchases
         WHERE company_id = $1 AND date >= $2 AND date <= $3 AND status IN ('posted','partially_paid','paid')`,
        [companyId, range.from, range.to],
      );
      return {
        meta: { companyId, from: range.from, to: range.to, previousFrom: prev.from, previousTo: prev.to, days: daysBetween(range.from, range.to) + 1, ms: Date.now() - started, generatedAt: new Date().toISOString() },
        totals: cmp.current,
        previous: cmp.previous,
        change: cmp.change,
        comparable: cmp.comparable,
        comparisonNote: cmp.reason,
        series,
        purchases: { total: round(Number(purchaseRows[0]?.total || 0), 2), count: Number(purchaseRows[0]?.count || 0) },
        collections: { collected: collections, collectionRatePct: cmp.current.revenue > 0 ? round((collections / (cmp.current.revenue + cmp.current.tax)) * 100, 1) : null },
        receivables: { open: age.totalOpen, overdue: age.overdue, overdueCount: age.overdueCount, aging: age.buckets },
        inventory: { stockValue, lowStock, items: products.length },
        topProducts: productRows.slice(0, 5),
        worstProducts: [...productRows].reverse().slice(0, 5),
        topCustomers: customerRows.slice(0, 5),
        averages: { orderValue: cmp.current.invoiceCount ? round(cmp.current.revenue / cmp.current.invoiceCount, 2) : 0, revenuePerCustomer: cmp.current.customerCount ? round(cmp.current.revenue / cmp.current.customerCount, 2) : 0 },
      };
    });
  }

  async trends(companyId: string, query: { from?: string; to?: string; grain?: 'day' | 'week' | 'month' } & AnalyticsFilters) {
    const started = Date.now();
    const range = this.range(query, 365);
    const grain = query.grain === 'day' || query.grain === 'month' ? query.grain : 'week';
    return this.cached(`analytics:${companyId}:trends:${range.from}:${range.to}:${grain}:${query.category || ''}`, 120, async () => {
      const lines = await this.loadSalesLines(companyId, range, query);
      const bucket = (d: string) => (grain === 'day' ? d : grain === 'month' ? d.slice(0, 7) : isoWeekStart(d));
      const groups = groupBy(lines, (l) => bucket(l.date));
      const series = [...groups.entries()]
        .map(([key, list]) => {
          const t = totals(list);
          return { key, revenue: t.revenue, cost: t.cost, profit: t.profit, invoices: t.invoiceCount, customers: t.customerCount, marginPct: t.marginPct, quantity: t.quantity };
        })
        .sort((a, b) => a.key.localeCompare(b.key));
      const purchaseRows = await this.ds.query(
        `SELECT date, total::float AS total FROM analytics.v_purchases WHERE company_id = $1 AND date >= $2 AND date <= $3 AND status IN ('posted','partially_paid','paid')`,
        [companyId, range.from, range.to],
      );
      const purchaseFacts: { date: string; total: number }[] = purchaseRows.map((r: any) => ({ date: dayKey(r.date), total: Number(r.total) }));
      const purchaseGroups = groupBy(purchaseFacts, (r) => bucket(r.date));
      const purchases = [...purchaseGroups.entries()].map(([key, list]) => ({ key, purchases: round(sumBy(list, (r) => r.total), 2) })).sort((a, b) => a.key.localeCompare(b.key));
      return { meta: { companyId, from: range.from, to: range.to, grain, ms: Date.now() - started }, series, purchases };
    });
  }

  async breakdown(companyId: string, query: { from?: string; to?: string; dimension?: string; metric?: string; limit?: number } & AnalyticsFilters) {
    const started = Date.now();
    const range = this.range(query);
    const dimension = ['product', 'customer', 'category'].includes(query.dimension || '') ? query.dimension! : 'product';
    const metric = ['revenue', 'profit', 'quantity', 'margin'].includes(query.metric || '') ? query.metric! : 'revenue';
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 200);
    const lines = await this.loadSalesLines(companyId, range, query);
    const rows = dimension === 'product' ? abcByProduct(lines, 'revenue').rows : [];
    void rows;
    const groups = groupBy(lines, (l) => (dimension === 'product' ? l.productId : dimension === 'customer' ? l.customerId : l.category));
    const value = (list: SaleLineFact[]) => {
      const revenue = round(sumBy(list, (l) => l.net - l.returnedNet), 2);
      const cost = round(sumBy(list, (l) => l.cost - l.returnedCost), 2);
      const quantity = round(sumBy(list, (l) => l.quantity - l.returnedQty), 3);
      return { revenue, cost, profit: round(revenue - cost, 2), quantity, marginPct: revenue ? round(((revenue - cost) / revenue) * 100, 2) : null };
    };
    const all = [...groups.entries()].map(([key, list]) => {
      const v = value(list);
      const metricValue = metric === 'profit' ? v.profit : metric === 'quantity' ? v.quantity : metric === 'margin' ? v.marginPct ?? 0 : v.revenue;
      return {
        key,
        label: dimension === 'product' ? list[0].productName : dimension === 'customer' ? list[0].customerName : key,
        extra: dimension === 'product' ? `${list[0].sku} · ${list[0].category}` : dimension === 'customer' ? list[0].customerCode : undefined,
        ...v, metricValue: round(metricValue, 2), invoices: new Set(list.map((l) => l.invoiceId)).size,
      };
    }).sort((a, b) => b.metricValue - a.metricValue);
    const totalMetric = sum(all.map((r) => r.metricValue));
    return {
      meta: { companyId, from: range.from, to: range.to, dimension, metric, ms: Date.now() - started },
      rows: all.slice(0, limit).map((r) => ({ ...r, sharePct: totalMetric ? round((r.metricValue / totalMetric) * 100, 2) : 0 })),
      total: round(totalMetric, 2),
      rowCount: all.length,
    };
  }

  // -------------------------------------------------------------------------------------------
  // 1b. Purchases: the buying side of the same business
  // -------------------------------------------------------------------------------------------
  async purchases(companyId: string, query: { from?: string; to?: string; grain?: 'day' | 'week' | 'month' } = {}) {
    const started = Date.now();
    const range = this.range(query);
    const grain = query.grain === 'day' || query.grain === 'month' ? query.grain : 'week';
    const bucket = (day: string) => (grain === 'day' ? day : grain === 'month' ? day.slice(0, 7) : isoWeekStart(day));
    return this.cached(`analytics:${companyId}:purchases:${range.from}:${range.to}:${grain}`, 120, async () => {
      const [invoices, lines] = await Promise.all([
        this.ds.query(
          `SELECT id, number, supplier_id, supplier_name, date, total::float AS total, tax_total::float AS tax_total,
                  (total - tax_total)::float AS net
           FROM analytics.v_purchases
           WHERE company_id = $1 AND date >= $2 AND date <= $3 AND status IN ('posted','partially_paid','paid')
           ORDER BY date`,
          [companyId, range.from, range.to],
        ),
        this.ds.query(
          `SELECT purchase_id, date, supplier_id, supplier_name, product_id, sku, product_name, category,
                  quantity::float AS quantity, net::float AS net
           FROM analytics.v_purchase_lines
           WHERE company_id = $1 AND date >= $2 AND date <= $3`,
          [companyId, range.from, range.to],
        ),
      ]);
      const report = purchasesReport({
        invoices: invoices.map((r: any): PurchaseFact => ({
          id: r.id, number: r.number, supplierId: r.supplier_id, supplierName: r.supplier_name || 'مورد محذوف',
          date: dayKey(r.date), total: Number(r.total), net: Number(r.net), tax: Number(r.tax_total),
        })),
        lines: lines.map((r: any): PurchaseLineFact => ({
          purchaseId: r.purchase_id, date: dayKey(r.date), supplierId: r.supplier_id, supplierName: r.supplier_name || '',
          productId: r.product_id, sku: r.sku || '', productName: r.product_name || 'صنف محذوف',
          category: r.category || 'غير مصنف', quantity: Number(r.quantity), net: Number(r.net),
        })),
        bucket,
        from: range.from,
        to: range.to,
      });
      return { meta: { companyId, from: range.from, to: range.to, grain, ms: Date.now() - started }, ...report };
    });
  }

  // -------------------------------------------------------------------------------------------
  // 2. Inventory health: slow movers, dead stock, near-stockout
  // -------------------------------------------------------------------------------------------
  async inventory(companyId: string, query: { from?: string; to?: string; slowDays?: number; leadTimeDays?: number } = {}) {
    const started = Date.now();
    const range = this.range(query, 180);
    const slowDays = Math.min(Math.max(Number(query.slowDays) || 60, 7), 365);
    const leadTimeDays = Math.min(Math.max(Number(query.leadTimeDays) || 14, 1), 180);
    return this.cached(`analytics:${companyId}:inventory:${range.from}:${range.to}:${slowDays}:${leadTimeDays}`, 180, async () => {
      const [products, lines, movements] = await Promise.all([
        this.loadProducts(companyId),
        this.loadSalesLines(companyId, range),
        this.ds.query(`SELECT date, quantity::float AS quantity FROM analytics.v_stock_movements WHERE company_id = $1 AND date >= $2 AND date <= $3`, [companyId, range.from, range.to]),
      ]);
      const lastSale = new Map<string, string>();
      const qty90 = new Map<string, number>();
      const from90 = addDays(range.to, -90);
      for (const l of lines) {
        const prev = lastSale.get(l.productId);
        if (!prev || l.date > prev) lastSale.set(l.productId, l.date);
        if (l.date >= from90) qty90.set(l.productId, (qty90.get(l.productId) || 0) + (l.quantity - l.returnedQty));
      }
      const rows = products.map((p) => {
        const last = lastSale.get(p.id);
        const daysSinceSale = last ? daysBetween(last, range.to) : null;
        const dailyRate = (qty90.get(p.id) || 0) / 90;
        const value = round(p.stockQty * p.cost, 2);
        const status = p.stockQty <= 0 ? 'نفد' : daysSinceSale === null || daysSinceSale >= slowDays ? 'راكد' : p.stockQty <= p.reorderLevel ? 'قرب النفاد' : 'سليم';
        return {
          productId: p.id, sku: p.sku, name: p.name, category: p.category,
          stock: round(p.stockQty, 3), reorderLevel: p.reorderLevel, cost: p.cost, value,
          lastSaleDate: last ?? null, daysSinceSale,
          dailyRate: round(dailyRate, 3),
          daysOfCover: dailyRate > 0 ? round(p.stockQty / dailyRate, 1) : null,
          status,
        };
      });
      const stockValue = round(sumBy(rows, (r) => r.value), 2);
      const slow = rows.filter((r) => r.status === 'راكد' && r.stock > 0);
      const dead = rows.filter((r) => r.daysSinceSale === null && r.stock > 0);
      const near = rows.filter((r) => r.daysOfCover !== null && r.daysOfCover <= leadTimeDays).sort((a, b) => (a.daysOfCover ?? 0) - (b.daysOfCover ?? 0));
      const lowStock = rows.filter((r) => r.stock <= r.reorderLevel);
      const movementSeries = stockMovementSeries(
        movements.map((m: any) => ({ date: dayKey(m.date), quantity: Number(m.quantity) })),
        isoWeekStart,
      );
      return {
        meta: { companyId, from: range.from, to: range.to, slowDays, leadTimeDays, ms: Date.now() - started },
        movements: movementSeries,
        movementsNote: 'الحركات الداخلة والخارجة أسبوعياً من حركات المخزون المسجلة (رصيد افتتاحي، بيع، شراء، مرتجع، تسوية). القيمة المالية للرصيد الحالي محسوبة بالتكلفة.',
        summary: {
          items: rows.length,
          stockValue,
          slowMoving: slow.length,
          slowValue: round(sumBy(slow, (r) => r.value), 2),
          deadStock: dead.length,
          deadValue: round(sumBy(dead, (r) => r.value), 2),
          belowReorder: lowStock.length,
          outOfStock: rows.filter((r) => r.stock <= 0).length,
          nearStockout: near.length,
        },
        slowMoving: [...slow].sort((a, b) => b.value - a.value).slice(0, 50),
        nearStockout: near.slice(0, 50),
        byCategory: [...groupBy(rows, (r) => r.category).entries()].map(([category, list]) => ({
          category, items: list.length, value: round(sumBy(list, (r) => r.value), 2), slow: list.filter((r) => r.status === 'راكد').length,
        })).sort((a, b) => b.value - a.value),
        rows,
      };
    });
  }

  // -------------------------------------------------------------------------------------------
  // 3. ABC, RFM, margin, collections, anomalies
  // -------------------------------------------------------------------------------------------
  async abc(companyId: string, query: { from?: string; to?: string; by?: string } = {}) {
    const range = this.range(query, 365);
    const basis: AbcBasis = query.by === 'profit' ? 'profit' : query.by === 'movement' ? 'movement' : 'revenue';
    return this.cached(`analytics:${companyId}:abc:${range.from}:${range.to}:${basis}`, 300, async () => {
      const lines = await this.loadSalesLines(companyId, range);
      const result = abcByProduct(lines, basis);
      const basisLabel = basis === 'revenue' ? 'الإيراد' : basis === 'profit' ? 'الربح' : 'حركة الكمية';
      return {
        meta: { companyId, from: range.from, to: range.to, basis, ms: 0 },
        basis, basisLabel,
        summary: result.summary,
        rows: result.rows,
        note: `تصنيف ABC حسب ${basisLabel}: A أول ٨٠% من القيمة، B حتى ٩٥%، C الباقي.`,
      };
    });
  }

  async rfm(companyId: string, query: { from?: string; to?: string } = {}) {
    const range = this.range(query, 365);
    return this.cached(`analytics:${companyId}:rfm:${range.from}:${range.to}`, 300, async () => {
      const [lines, customers] = await Promise.all([this.loadSalesLines(companyId, range), this.loadCustomers(companyId)]);
      const result = rfm(lines, range.to, customers);
      return {
        meta: { companyId, from: range.from, to: range.to, asOf: range.to },
        ...result,
        note: 'R = أيام منذ آخر شراء، F = عدد الفواتير، M = صافي الإيراد. كل بُعد مقسّم إلى خمس درجات بمقارنة العميل ببقية العملاء في نفس الفترة.',
      };
    });
  }

  async margin(companyId: string, query: { from?: string; to?: string; dimension?: string } = {}) {
    const range = this.range(query);
    const dimension = (['product', 'customer', 'category'] as const).find((d) => d === query.dimension) || 'product';
    return this.cached(`analytics:${companyId}:margin:${range.from}:${range.to}:${dimension}`, 180, async () => {
      const lines = await this.loadSalesLines(companyId, range);
      const rows = marginBy(lines, dimension);
      const t = totals(lines);
      return {
        meta: { companyId, from: range.from, to: range.to, dimension },
        totals: t,
        rows,
        definition: 'الهامش الحقيقي = صافي الإيراد (بعد كل خصم) − تكلفة البضاعة المباعة − أثر المرتجعات. ليس هو مجمل الربح في قائمة الدخل لأنه يستخدم تكلفة كل بند كما سُجلت عند الترحيل.',
      };
    });
  }

  async collections(companyId: string, query: { weeks?: number } = {}) {
    const started = Date.now();
    const asOf = isoDay(new Date());
    const weeks = Math.min(Math.max(Number(query.weeks) || 8, 1), 26);
    return this.cached(`analytics:${companyId}:collections:${asOf}:${weeks}`, 120, async () => {
      const [invoices, payments, customers] = await Promise.all([
        this.loadInvoices(companyId),
        this.loadPayments(companyId),
        this.loadCustomers(companyId),
      ]);
      const age = aging(invoices, asOf);
      const priorities = collectionPriorities(invoices, asOf, customers);
      const openInvoices = age.open.map((i) => ({ id: i.id, customerId: i.customerId, outstanding: round(i.total - i.paidAmount - i.returnedAmount, 2), daysPastDue: daysBetween(i.dueDate || i.date, asOf) }));

      // How long each customer actually takes to pay: last payment date of every settled invoice.
      const lastPayment = new Map<string, string>();
      for (const p of payments.filter((x) => !x.isCancelled)) {
        const prev = lastPayment.get(p.invoiceId);
        if (!prev || p.date > prev) lastPayment.set(p.invoiceId, p.date);
      }
      const historyByCustomer = new Map<string, { daysToPay: number }[]>();
      const allDays: number[] = [];
      for (const inv of invoices) {
        const last = lastPayment.get(inv.id);
        if (!last) continue;
        const outstanding = inv.total - inv.paidAmount - inv.returnedAmount;
        if (outstanding > 0.01) continue;
        const days = Math.max(0, daysBetween(inv.date, last));
        allDays.push(days);
        const list = historyByCustomer.get(inv.customerId) || [];
        list.push({ daysToPay: days });
        historyByCustomer.set(inv.customerId, list);
      }
      const hazard = companyHazard(allDays, weeks);
      const projection = expectedCollections({ openInvoices, paymentsByCustomer: historyByCustomer, weeks, companyHazard: hazard });
      const dso = (() => {
        const window = invoices.filter((i) => daysBetween(i.date, asOf) <= 90 && daysBetween(i.date, asOf) >= 0);
        const revenue = sumBy(window, (i) => i.total - i.taxTotal);
        const open = sumBy(window, (i) => Math.max(0, i.total - i.paidAmount - i.returnedAmount));
        return revenue > 0 ? round((open / revenue) * 90, 1) : null;
      })();
      const lateInvoices: LateInvoice[] = invoices.map((i) => ({
        id: i.id, number: i.number, customerId: i.customerId,
        customerCode: customers.find((c) => c.id === i.customerId)?.code || '',
        customerName: customers.find((c) => c.id === i.customerId)?.name || '',
        date: i.date, dueDate: i.dueDate || i.date, total: i.total,
        outstanding: round(i.total - i.paidAmount - i.returnedAmount, 2),
        paidDate: lastPayment.get(i.id) || null, status: i.status,
      }));
      const lateModel = trainLatePaymentModel(lateInvoices, asOf);
      return {
        meta: { companyId, asOf, weeks, ms: Date.now() - started },
        summary: {
          open: age.totalOpen, overdue: age.overdue, overdueCount: age.overdueCount,
          openCount: age.open.length, dso,
          // A zero here would read as "this company collects on the day it invoices", which is the
          // opposite of what an overdue list says. Fewer than three completed payments is not an
          // average, so the figure is null and the screen says why.
          averageDaysToPay: allDays.length >= 3 ? round(mean(allDays), 1) : null,
          paymentSamples: allDays.length,
          averageDaysToPayNote: allDays.length >= 3
            ? `محسوب على ${allDays.length} فاتورة سُددت بالكامل (تاريخ آخر دفعة ناقص تاريخ الفاتورة)`
              + (round(mean(allDays), 1) === 0
                ? '. المتوسط صفر لأن كل فاتورة مسددة هنا سُددت في يوم إصدارها، لا لأن الحساب معطّل'
                : '')
            : allDays.length === 0
              ? 'غير متاح: لا توجد فواتير سُددت بالكامل بعد، فلا توجد عينات لقياس متوسط أيام السداد'
              : `غير متاح: ${allDays.length} فاتورة مسددة فقط، وهي أقل من أن تعطي متوسطاً ذا معنى (الحد ٣)`,
          collectedLast90: round(sumBy(payments.filter((p) => !p.isCancelled && daysBetween(p.date, asOf) <= 90), (p) => p.amount), 2),
        },
        aging: age.buckets,
        priorities: priorities.slice(0, 40),
        expectedCollections: projection,
        latePaymentModel: lateModel,
        note: 'الأعمار محسوبة من تاريخ الاستحقاق. DSO تقريبي على نافذة ٩٠ يوماً. التوقعات لا تُنشئ قيوداً ولا تعدّل أرصدة.',
      };
    });
  }

  async anomalies(companyId: string, query: { from?: string; to?: string } = {}) {
    const range = this.range(query, 180);
    return this.cached(`analytics:${companyId}:anomalies:${range.from}:${range.to}`, 180, async () => {
      const [lines, payments, daily] = await Promise.all([
        this.loadSalesLines(companyId, range),
        this.loadPayments(companyId, range),
        this.ds.query(`SELECT day, net::float AS net FROM analytics.v_daily_sales WHERE company_id = $1 AND day >= $2 AND day <= $3 ORDER BY day`, [companyId, range.from, range.to]),
      ]);
      const dailyRevenue = daily.map((r: any) => ({ date: dayKey(r.day), value: Number(r.net) }));
      const found = detectAnomalies({ dailyRevenue, lines, payments });
      return {
        meta: { companyId, from: range.from, to: range.to, days: dailyRevenue.length },
        anomalies: found,
        counts: found.reduce((acc: Record<string, number>, a) => { acc[a.kind] = (acc[a.kind] || 0) + 1; return acc; }, {}),
        method: 'انحراف معدّل (وسيط + MAD) للمبيعات اليومية، وحدود IQR لأسعار وكميات البنود، ومقارنة كل دفعة بوسيط تحصيلات نفس العميل. كل بند يشرح الرقم الذي أطلقه.',
      };
    });
  }

  // -------------------------------------------------------------------------------------------
  // 4. Forecasts
  // -------------------------------------------------------------------------------------------
  async demand(companyId: string, query: { productId?: string; horizon?: number; grain?: 'week' | 'day'; limit?: number } = {}) {
    const started = Date.now();
    const horizon = Math.min(Math.max(Number(query.horizon) || 4, 1), 26);
    const grain = query.grain === 'day' ? 'day' : 'week';
    const to = isoDay(new Date());
    const from = addDays(to, -7 * 104);
    return this.cached(`analytics:${companyId}:demand:${query.productId || 'top'}:${horizon}:${grain}:${query.limit || 5}`, 300, async () => {
      const [lines, products] = await Promise.all([this.loadSalesLines(companyId, { from, to }), this.loadProducts(companyId)]);
      const byProduct = groupBy(lines, (l) => l.productId);
      const revenueByProduct = [...byProduct.entries()].map(([id, list]) => ({ id, revenue: sumBy(list, (l) => l.net - l.returnedNet) })).sort((a, b) => b.revenue - a.revenue);
      const limit = Math.min(Math.max(Number(query.limit) || 5, 1), 20);
      const targets = query.productId ? [{ id: query.productId, revenue: 0 }] : revenueByProduct.slice(0, limit);
      const productById = new Map(products.map((p) => [p.id, p]));
      const items = targets.map(({ id }) => {
        const product = productById.get(id);
        const rows = (byProduct.get(id) || []).map((l) => ({ date: l.date, quantity: l.quantity - l.returnedQty }));
        const series = grain === 'week' ? weeklySeries(rows, from, to) : dailySeries(rows, from, to);
        const forecast: DemandForecast = demandForecast(series, { horizon, grain, season: grain === 'week' ? 4 : 7 });
        const weeklyMean = grain === 'week' ? mean(forecast.forecast.map((f) => f.value)) : mean(forecast.forecast.map((f) => f.value)) * 7;
        const stock = product
          ? stockoutRisk({ product, weeklyMean, residualStd: forecast.residualStd * (grain === 'week' ? 1 : 7), leadTimeDays: 14 })
          : null;
        return {
          productId: id,
          sku: product?.sku ?? '',
          name: product?.name ?? 'صنف محذوف',
          category: product?.category ?? 'غير مصنف',
          stock: product?.stockQty ?? 0,
          weeklyMean: round(weeklyMean, 2),
          forecast,
          stockout: stock,
        };
      });
      return {
        meta: { companyId, from, to, horizon, grain, ms: Date.now() - started },
        items,
        note: 'كل نموذج يُقارن بخط أساس على بيانات لم يرها (تقسيم زمني). النطاق مشتق من تشتت أخطاء النموذج، وليس ضماناً.',
      };
    });
  }

  /** Sales forecast for the next periods: the same engine as demand, applied to revenue per week. */
  async salesForecast(companyId: string, query: { horizon?: number; grain?: 'week' | 'month' } = {}) {
    const started = Date.now();
    const horizon = Math.min(Math.max(Number(query.horizon) || 4, 1), 12);
    const to = isoDay(new Date());
    const from = addDays(to, -7 * 78);
    return this.cached(`analytics:${companyId}:sales-forecast:${horizon}:${to}`, 300, async () => {
      const rows = await this.ds.query(
        `SELECT day, net::float AS net FROM analytics.v_daily_sales WHERE company_id = $1 AND day >= $2 AND day <= $3 ORDER BY day`,
        [companyId, from, to],
      );
      const series: Point[] = weeklySeries(rows.map((r: any) => ({ date: dayKey(r.day), quantity: Number(r.net) })), from, to);
      const forecast = demandForecast(series, { horizon, grain: 'week', season: 4 });
      const historyTotal = round(sum(series.map((p) => p.value)), 2);
      return {
        meta: { companyId, from, to, horizon, grain: 'week', ms: Date.now() - started },
        historyTotal,
        weeks: series.length,
        forecast,
        empty: series.length < 8 || historyTotal <= 0,
        reason: series.length < 8 || historyTotal <= 0
          ? `لا يوجد تاريخ كافٍ لتوقّع مبيعات: ${series.length} أسبوعاً بقيمة ${historyTotal} في آخر ٧٨ أسبوعاً`
          : null,
        note: 'توقّع إحصائي لصافي المبيعات الأسبوعية. يُقاس على أسابيع لم يرها النموذج ويُقارن بخط أساس، والنطاق من تشتت أخطائه. لا يغيّر قيداً ولا مخزوناً.',
      };
    });
  }

  async cashflow(companyId: string, query: { weeks?: number } = {}) {
    const weeks = Math.min(Math.max(Number(query.weeks) || 8, 1), 26);
    const to = isoDay(new Date());
    const from = addDays(to, -180);
    return this.cached(`analytics:${companyId}:cashflow:${weeks}:${to}`, 180, async () => {
      const collections = await this.collections(companyId, { weeks });
      const purchases = await this.ds.query(
        `SELECT date, total::float AS total FROM analytics.v_purchases
         WHERE company_id = $1 AND date >= $2 AND date <= $3 AND status IN ('posted','partially_paid','paid')`,
        [companyId, from, to],
      );
      const weekly = new Map<string, number>();
      for (const row of purchases) {
        const key = isoWeekStart(dayKey(row.date));
        weekly.set(key, (weekly.get(key) || 0) + Number(row.total));
      }
      const outflows = [...weekly.values()];
      const avgOutflow = outflows.length ? mean(outflows) : 0;
      const sd = outflows.length > 1 ? Math.sqrt(mean(outflows.map((o) => (o - avgOutflow) ** 2))) : 0;
      const rows = collections.expectedCollections.weeks.map((w) => {
        const outflow = round(avgOutflow, 2);
        return { ...w, expectedOutflow: outflow, net: round(w.expectedCollections - outflow, 2) };
      });
      return {
        meta: { companyId, to, weeks },
        weeks: rows,
        assumptions: [
          ...collections.expectedCollections.assumptions,
          `التدفق الخارج المتوقع = متوسط قيمة فواتير الشراء الأسبوعية في آخر ٦ أشهر (${round(avgOutflow, 2)} ± ${round(1.28 * sd, 2)})، وليس التزاماً مؤكداً.`,
          'لا يدخل في الحساب رواتب أو إيجارات أو ضرائب غير مسجلة في النظام.',
        ],
        summary: {
          expectedCollections: round(sumBy(rows, (r) => r.expectedCollections), 2),
          expectedOutflow: round(sumBy(rows, (r) => r.expectedOutflow), 2),
          net: round(sumBy(rows, (r) => r.net), 2),
        },
        note: 'توقّع للتدفق النقدي من سلوك السداد المسجل. لا يُنشئ قيداً ولا يعدّل رصيداً.',
      };
    });
  }

  async latePayment(companyId: string) {
    const result = await this.collections(companyId, { weeks: 8 });
    return { meta: { companyId, asOf: result.meta.asOf }, model: result.latePaymentModel };
  }

  // -------------------------------------------------------------------------------------------
  // 5. Data quality: report, and approved fixes for master data only
  // -------------------------------------------------------------------------------------------
  private async qualityDataset(companyId: string): Promise<QualityDataset> {
    const [customers, products, invoices, lines, payments, entries, movements, returns] = await Promise.all([
      this.ds.query(`SELECT id, code, name, phone, email, credit_limit, created_at FROM analytics.v_customers WHERE company_id = $1`, [companyId]),
      // Raw products, not the analytics view: the view normalises an empty category to "غير مصنف" so
      // the dashboards never show a blank slice, and that normalisation would hide exactly the defect
      // the quality check exists to find. Quality reads what is stored, not what is presented.
      this.ds.query(`SELECT id, sku, name, category, price, cost, stock_qty, reorder_level, is_active FROM products WHERE company_id = $1`, [companyId]),
      this.ds.query(`SELECT id, number, customer_id, date, due_date, status, subtotal, discount, tax_total, total, paid_amount, returned_amount FROM analytics.v_invoices WHERE company_id = $1`, [companyId]),
      this.ds.query(`SELECT invoice_id, line_id, product_id, quantity, unit_price, unit_cost, discount_amount, allocated_discount, tax_amount, line_total, returned_qty FROM analytics.v_invoice_lines_all WHERE company_id = $1`, [companyId]),
      this.ds.query(`SELECT id, invoice_id, customer_id, date, amount, is_cancelled FROM analytics.v_payments WHERE company_id = $1`, [companyId]),
      this.ds.query(`SELECT id, number, date, status, total_debit, total_credit, sum_debit, sum_credit, source_type, source_id, line_count FROM analytics.v_entries_balanced WHERE company_id = $1`, [companyId]),
      this.ds.query(`SELECT id, product_id, type, quantity, balance_after, date FROM analytics.v_stock_movements WHERE company_id = $1`, [companyId]),
      this.ds.query(`SELECT id, invoice_id, net_total, tax_total, total, date FROM analytics.v_sales_returns WHERE company_id = $1`, [companyId]),
    ]);
    return {
      today: isoDay(new Date()),
      customers: customers.map((r: any): QualityCustomer => ({ id: r.id, code: r.code, name: r.name, phone: r.phone, email: r.email, creditLimit: Number(r.credit_limit), createdAt: r.created_at ? dayKey(r.created_at) : undefined })),
      products: products.map((r: any): QualityProduct => ({ id: r.id, sku: r.sku, name: r.name, category: r.category, price: Number(r.price), cost: Number(r.cost), stockQty: Number(r.stock_qty), reorderLevel: Number(r.reorder_level), isActive: r.is_active })),
      invoices: invoices.map((r: any): QualityInvoice => ({ id: r.id, number: r.number, customerId: r.customer_id, date: dayKey(r.date), dueDate: r.due_date ? dayKey(r.due_date) : undefined, status: r.status, subtotal: Number(r.subtotal), discount: Number(r.discount), taxTotal: Number(r.tax_total), total: Number(r.total), paidAmount: Number(r.paid_amount), returnedAmount: Number(r.returned_amount) })),
      lines: lines.map((r: any): QualityLine => ({ id: r.line_id, invoiceId: r.invoice_id, productId: r.product_id, quantity: Number(r.quantity), unitPrice: Number(r.unit_price), unitCost: Number(r.unit_cost), discountAmount: Number(r.discount_amount), allocatedDiscount: Number(r.allocated_discount), taxAmount: Number(r.tax_amount), lineTotal: Number(r.line_total), returnedQty: Number(r.returned_qty) })),
      payments: payments.map((r: any): QualityPayment => ({ id: r.id, invoiceId: r.invoice_id, customerId: r.customer_id, date: dayKey(r.date), amount: Number(r.amount), isCancelled: !!r.is_cancelled })),
      entries: entries.map((r: any): QualityEntry => ({ id: r.id, number: r.number, date: dayKey(r.date), status: r.status, totalDebit: Number(r.total_debit), totalCredit: Number(r.total_credit), sumDebit: Number(r.sum_debit), sumCredit: Number(r.sum_credit), sourceType: r.source_type, sourceId: r.source_id, lineCount: Number(r.line_count) })),
      movements: movements.map((r: any): QualityMovement => ({ id: r.id, productId: r.product_id, type: r.type, quantity: Number(r.quantity), balanceAfter: Number(r.balance_after), date: dayKey(r.date) })),
      returns: returns.map((r: any): QualityReturn => ({ id: r.id, invoiceId: r.invoice_id, netTotal: Number(r.net_total), taxTotal: Number(r.tax_total), total: Number(r.total), date: dayKey(r.date) })),
    };
  }

  private proposalId(issue: QualityIssue): string | null {
    return issue.fix ? `fix:${issue.type}:${issue.fix.recordId}:${issue.fix.field}` : null;
  }

  async quality(companyId: string) {
    const started = Date.now();
    return this.cached(`analytics:${companyId}:quality:${isoDay(new Date())}`, 60, async () => {
      const ds = await this.qualityDataset(companyId);
      const issues = runQualityChecks(ds);
      const summary = summariseQuality(issues, ds);
      // A rejection is a decision a person made, so it lives in the audit log, not in a cache: the
      // latest rejection per proposal is read back here, and it stops offering the same fix again
      // until the value underneath changes.
      const rejections = await this.ds.query(
        `SELECT meta->>'proposalId' AS proposal_id, meta->>'before' AS before_value, user_name, created_at, meta->>'reason' AS reason
         FROM activity_logs
         WHERE company_id = $1 AND action = 'analytics.fix.reject' AND meta ? 'proposalId'
         ORDER BY created_at DESC`,
        [companyId],
      );
      const latestRejection = new Map<string, any>();
      for (const row of rejections) if (!latestRejection.has(row.proposal_id)) latestRejection.set(row.proposal_id, row);
      return {
        meta: { companyId, checkedAt: new Date().toISOString(), ms: Date.now() - started },
        summary,
        issues: issues.map((i) => {
          const proposalId = this.proposalId(i);
          const rejection = proposalId ? latestRejection.get(proposalId) : null;
          const sameValue = rejection ? String(rejection.before_value ?? '') === String(i.fix?.before ?? '') : false;
          return {
            ...i,
            proposalId,
            rejected: sameValue,
            rejectedBy: sameValue ? rejection.user_name : null,
            rejectedAt: sameValue ? rejection.created_at : null,
            rejectReason: sameValue ? rejection.reason : null,
          };
        }),
        policy: {
          autoFixAllowed: ['customer.name', 'customer.creditLimit', 'product.category', 'product.reorderLevel'],
          neverAutoFixed: ['invoices', 'invoice_items', 'payments', 'journal_entries', 'journal_lines', 'inventory_movements', 'sales_returns'],
          statement: 'لا يعدّل النظام أي بيانات مالية مرحّلة تلقائياً. الإصلاحات المقترحة تخص البيانات الأساسية فقط، وتحتاج موافقة مستخدم مخوّل، وتُسجّل في سجل النشاط بالقيمة قبل وبعد.',
        },
      };
    });
  }

  /**
   * Applies the approved proposals. Everything else is refused with a reason: a proposal for a
   * posted financial row is never executed, whatever id is sent.
   */
  async applyFixes(user: User, ids: string[]) {
    if (!Array.isArray(ids) || !ids.length) throw new BadRequestException('أرسل مقترحاً واحداً على الأقل');
    if (ids.length > 50) throw new BadRequestException('٥٠ مقترحاً كحد أقصى في الطلب الواحد');
    const companyId = user.companyId;
    const report = await this.quality(companyId);
    const byId = new Map<string, QualityIssue>();
    for (const issue of report.issues) if (issue.proposalId) byId.set(issue.proposalId, issue);

    const columns: Record<string, string> = {
      'customer.name': 'name',
      'customer.creditLimit': 'credit_limit',
      'product.category': 'category',
      'product.reorderLevel': 'reorder_level',
    };
    const tables: Record<string, string> = { customer: 'customers', product: 'products' };
    const applied: { id: string; label: string; field: string; before: any; after: any }[] = [];
    const refused: { id: string; reason: string }[] = [];

    for (const id of ids) {
      const issue = byId.get(id);
      if (!issue || !issue.fix) {
        refused.push({ id, reason: 'المقترح غير موجود أو لم يعد صالحاً: المشكلة اختفت أو تغيّرت البيانات' });
        continue;
      }
      const key = `${issue.fix.entity}.${issue.fix.field}`;
      const column = columns[key];
      const table = tables[issue.fix.entity];
      if (!column || !table) {
        refused.push({ id, reason: `هذا الحقل ليس ضمن حقول البيانات الأساسية القابلة للإصلاح (${key})` });
        continue;
      }
      // One finding can cover several records ("three products have no category"). Approving it
      // repairs all of them and writes an audit row each, because a button that says it fixes the
      // finding and then fixes one record is a lie the reader only discovers later.
      const fixes = issue.fixes && issue.fixes.length ? issue.fixes : [issue.fix];
      for (const fix of fixes) {
        await this.ds.transaction(async (m) => {
          const rows = await m.query(`UPDATE ${table} SET ${column} = $1 WHERE id = $2 AND company_id = $3 RETURNING id`, [fix.after, fix.recordId, companyId]);
          if (!rows.length) throw new BadRequestException('السجل غير موجود في هذه الشركة');
          await this.core.log(m, user, 'analytics.fix.apply', issue.fix!.entity, fix.recordId,
            `إصلاح جودة بيانات: ${fix.recordLabel} · ${key}: ${String(fix.before)} ← ${String(fix.after)}`,
            { proposalId: id, issueType: issue.type, field: key, before: fix.before, after: fix.after, why: fix.why });
        });
        applied.push({ id, label: fix.recordLabel, field: key, before: fix.before, after: fix.after });
      }
    }
    await this.invalidate(companyId);
    const after = await this.quality(companyId);
    return { applied, refused, appliedCount: applied.length, refusedCount: refused.length, summaryBefore: report.summary, summaryAfter: after.summary };
  }

  /**
   * Records a refusal. Nothing is changed in the data; the decision is written to the activity log so
   * the same proposal is not offered again while the value underneath is unchanged, and so the next
   * reader can see who decided and why.
   */
  async rejectFixes(user: User, ids: string[], reason: string) {
    if (!Array.isArray(ids) || !ids.length) throw new BadRequestException('أرسل مقترحاً واحداً على الأقل');
    if (ids.length > 50) throw new BadRequestException('٥٠ مقترحاً كحد أقصى في الطلب الواحد');
    // A refusal without a written reason is not a decision anyone can review later, so it is refused
    // here as well as in the DTO: the audit row is the only place this decision survives.
    const cleanReason = String(reason ?? '').trim();
    if (cleanReason.length < 3) throw new BadRequestException('اكتب سبب الرفض: قرار بلا سبب لا يُسجَّل في سجل النشاط');
    const report = await this.quality(user.companyId);
    const byId = new Map<string, QualityIssue>();
    for (const issue of report.issues) if (issue.proposalId) byId.set(issue.proposalId, issue);
    const rejected: { id: string; label: string }[] = [];
    const refused: { id: string; reason: string }[] = [];
    for (const id of ids) {
      const issue = byId.get(id);
      if (!issue || !issue.fix) {
        refused.push({ id, reason: 'المقترح غير موجود أو لم يعد صالحاً' });
        continue;
      }
      const fixes = issue.fixes && issue.fixes.length ? issue.fixes : [issue.fix];
      for (const fix of fixes) {
        await this.core.log(null, user, 'analytics.fix.reject', fix.entity, fix.recordId,
          `رفض إصلاح جودة بيانات: ${fix.recordLabel} · ${fix.entity}.${fix.field}`,
          { proposalId: id, issueType: issue.type, field: `${fix.entity}.${fix.field}`, before: fix.before, after: fix.after, reason: cleanReason });
        rejected.push({ id, label: fix.recordLabel });
      }
    }
    await this.invalidate(user.companyId);
    return { rejected, refused, rejectedCount: rejected.length, refusedCount: refused.length };
  }

  private async invalidate(companyId: string) {
    try {
      const keys = await this.redis.keys(`analytics:${companyId}*`);
      if (keys.length) await this.redis.del(...keys);
    } catch {
      /* a cache that is down does not block the fix */
    }
  }

  // -------------------------------------------------------------------------------------------
  // 6. Export and the metric catalogue
  // -------------------------------------------------------------------------------------------
  async exportReport(companyId: string, report: string, format: 'csv' | 'xls', query: any = {}) {
    const sheets = await this.sheetsFor(companyId, report, query);
    const stamp = isoDay(new Date());
    if (format === 'xls') return { filename: `analytics-${report}-${stamp}.xls`, contentType: 'application/vnd.ms-excel; charset=utf-8', body: toSpreadsheetXml(sheets) };
    return { filename: `analytics-${report}-${stamp}.csv`, contentType: 'text/csv; charset=utf-8', body: toCsv(sheets[0]) };
  }

  private async sheetsFor(companyId: string, report: string, query: any): Promise<Sheet[]> {
    switch (report) {
      case 'overview': {
        const o = await this.overview(companyId, query);
        return [
          {
            name: 'ملخص', columns: [{ key: 'metric', title: 'المؤشر' }, { key: 'current', title: 'الفترة' }, { key: 'previous', title: 'الفترة السابقة' }, { key: 'change', title: 'التغير %' }],
            rows: [
              { metric: 'صافي الإيراد', current: o.totals.revenue, previous: o.previous.revenue, change: o.change.revenue },
              { metric: 'تكلفة البضاعة المباعة', current: o.totals.cost, previous: o.previous.cost, change: o.change.profit },
              { metric: 'الربح الإجمالي', current: o.totals.profit, previous: o.previous.profit, change: o.change.profit },
              { metric: 'هامش الربح %', current: o.totals.marginPct, previous: o.previous.marginPct, change: o.change.marginPct },
              { metric: 'عدد الفواتير', current: o.totals.invoiceCount, previous: o.previous.invoiceCount, change: o.change.invoiceCount },
              { metric: 'عدد العملاء', current: o.totals.customerCount, previous: o.previous.customerCount, change: o.change.customerCount },
              { metric: 'المرتجعات', current: o.totals.returns, previous: o.previous.returns, change: null },
              { metric: 'الخصومات', current: o.totals.discounts, previous: o.previous.discounts, change: null },
            ],
          },
          { name: 'الأصناف الأعلى', columns: [{ key: 'name', title: 'الصنف' }, { key: 'sku', title: 'الكود' }, { key: 'revenue', title: 'الإيراد' }, { key: 'profit', title: 'الربح' }, { key: 'marginPct', title: 'الهامش %' }], rows: o.topProducts },
          { name: 'العملاء الأعلى', columns: [{ key: 'name', title: 'العميل' }, { key: 'code', title: 'الكود' }, { key: 'revenue', title: 'الإيراد' }, { key: 'invoices', title: 'الفواتير' }], rows: o.topCustomers },
        ];
      }
      case 'trends': {
        const t = await this.trends(companyId, query);
        return [{ name: 'الاتجاه', columns: [{ key: 'key', title: 'الفترة' }, { key: 'revenue', title: 'الإيراد' }, { key: 'cost', title: 'التكلفة' }, { key: 'profit', title: 'الربح' }, { key: 'invoices', title: 'الفواتير' }, { key: 'marginPct', title: 'الهامش %' }], rows: t.series }];
      }
      case 'breakdown': {
        const b = await this.breakdown(companyId, query);
        return [{ name: 'التفصيل', columns: [{ key: 'label', title: 'الاسم' }, { key: 'extra', title: 'تفصيل' }, { key: 'revenue', title: 'الإيراد' }, { key: 'profit', title: 'الربح' }, { key: 'quantity', title: 'الكمية' }, { key: 'sharePct', title: 'النسبة %' }], rows: b.rows }];
      }
      case 'abc': {
        const a = await this.abc(companyId, query);
        return [{ name: 'ABC', columns: [{ key: 'label', title: 'الصنف' }, { key: 'extra', title: 'الكود' }, { key: 'value', title: 'القيمة' }, { key: 'sharePct', title: 'النسبة %' }, { key: 'cumulativePct', title: 'التراكمي %' }, { key: 'class', title: 'التصنيف' }], rows: a.rows }];
      }
      case 'rfm': {
        const r = await this.rfm(companyId, query);
        return [{ name: 'RFM', columns: [{ key: 'customerName', title: 'العميل' }, { key: 'recencyDays', title: 'أيام منذ آخر شراء' }, { key: 'frequency', title: 'عدد الفواتير' }, { key: 'monetary', title: 'الإيراد' }, { key: 'segment', title: 'الشريحة' }, { key: 'action', title: 'الإجراء المقترح' }], rows: r.rows }];
      }
      case 'margin': {
        const m = await this.margin(companyId, query);
        return [{ name: 'الهامش', columns: [{ key: 'label', title: 'الاسم' }, { key: 'gross', title: 'الإجمالي قبل الخصم' }, { key: 'discount', title: 'الخصم' }, { key: 'returns', title: 'المرتجع' }, { key: 'revenue', title: 'صافي الإيراد' }, { key: 'cost', title: 'التكلفة' }, { key: 'profit', title: 'الربح' }, { key: 'marginPct', title: 'الهامش %' }], rows: m.rows }];
      }
      case 'collections': {
        const c = await this.collections(companyId, query);
        return [
          { name: 'أولويات التحصيل', columns: [{ key: 'customerName', title: 'العميل' }, { key: 'outstanding', title: 'المستحق' }, { key: 'overdue', title: 'المتأخر' }, { key: 'oldestDaysLate', title: 'أقدم تأخر (يوم)' }, { key: 'score', title: 'الأولوية' }], rows: c.priorities },
          { name: 'الأعمار', columns: [{ key: 'label', title: 'الفئة' }, { key: 'invoices', title: 'الفواتير' }, { key: 'amount', title: 'القيمة' }], rows: c.aging },
        ];
      }
      case 'purchases': {
        // The purchases tab has its own export button, so the report it exports has to exist here:
        // without this case the button answered 400 "unknown report" and downloaded nothing.
        const p = await this.purchases(companyId, query);
        return [
          { name: 'ملخص المشتريات', columns: [{ key: 'metric', title: 'المؤشر' }, { key: 'value', title: 'القيمة' }], rows: [
            { metric: 'المشتريات بدون ضريبة', value: p.totals.net },
            { metric: 'الضريبة', value: p.totals.tax },
            { metric: 'عدد الفواتير', value: p.totals.invoices },
            { metric: 'الموردون', value: p.totals.suppliers },
            { metric: 'الأصناف', value: p.totals.items },
            { metric: 'متوسط الفاتورة', value: p.totals.averageInvoice },
          ] },
          { name: 'المشتريات أسبوعياً', columns: [{ key: 'key', title: 'الفترة' }, { key: 'purchases', title: 'القيمة' }, { key: 'invoices', title: 'الفواتير' }], rows: p.series },
          { name: 'حسب المورد', columns: [{ key: 'name', title: 'المورد' }, { key: 'purchases', title: 'القيمة' }, { key: 'invoices', title: 'الفواتير' }, { key: 'sharePct', title: 'النسبة %' }], rows: p.bySupplier },
          { name: 'أعلى الأصناف', columns: [{ key: 'name', title: 'الصنف' }, { key: 'sku', title: 'الكود' }, { key: 'quantity', title: 'الكمية' }, { key: 'purchases', title: 'القيمة' }], rows: p.topItems },
        ];
      }
      case 'inventory': {
        const i = await this.inventory(companyId, query);
        return [{ name: 'المخزون', columns: [{ key: 'sku', title: 'الكود' }, { key: 'name', title: 'الصنف' }, { key: 'stock', title: 'الرصيد' }, { key: 'value', title: 'القيمة' }, { key: 'daysSinceSale', title: 'أيام بلا بيع' }, { key: 'daysOfCover', title: 'أيام التغطية' }, { key: 'status', title: 'الحالة' }], rows: i.rows }];
      }
      case 'anomalies': {
        const a = await this.anomalies(companyId, query);
        return [{ name: 'الشذوذ', columns: [{ key: 'date', title: 'التاريخ' }, { key: 'kind', title: 'النوع' }, { key: 'label', title: 'السجل' }, { key: 'value', title: 'القيمة' }, { key: 'expected', title: 'المتوقع' }, { key: 'reason', title: 'السبب' }], rows: a.anomalies }];
      }
      case 'quality': {
        const q = await this.quality(companyId);
        return [{ name: 'جودة البيانات', columns: [{ key: 'severity', title: 'الخطورة' }, { key: 'title', title: 'المشكلة' }, { key: 'count', title: 'العدد' }, { key: 'detail', title: 'الشرح' }], rows: q.issues }];
      }
      case 'demand': {
        const d = await this.demand(companyId, query);
        const rows = d.items.flatMap((i) => i.forecast.forecast.map((f) => ({
          product: i.name, sku: i.sku, period: f.label, value: f.value, low: f.low, high: f.high,
          model: i.forecast.modelLabel, stock: i.stock, stockoutPct: i.stockout ? round(i.stockout.probability * 100, 1) : null,
        })));
        return [{ name: 'التوقعات', columns: [{ key: 'sku', title: 'الكود' }, { key: 'product', title: 'الصنف' }, { key: 'period', title: 'الفترة' }, { key: 'value', title: 'الطلب المتوقع' }, { key: 'low', title: 'الحد الأدنى' }, { key: 'high', title: 'الحد الأعلى' }, { key: 'model', title: 'النموذج' }, { key: 'stockoutPct', title: 'احتمال النفاد %' }], rows }];
      }
      default:
        throw new BadRequestException(`تقرير غير معروف: ${report}`);
    }
  }

  catalog() {
    return {
      metrics: METRIC_CATALOG,
      sources: {
        'analytics.v_sales_lines': 'بنود الفواتير المرحّلة (posted, partially_paid, paid, returned) مع تكلفة البند وقت الترحيل والمرتجع التابع له',
        'analytics.v_invoices': 'كل الفواتير بأي حالة، للفحص والتقارير',
        'analytics.v_payments': 'التحصيلات وعلامة الإلغاء',
        'analytics.v_purchases': 'فواتير الشراء المرحّلة',
        'analytics.v_daily_sales': 'تجميع يومي للإيراد والتكلفة وعدد الفواتير',
        'analytics.v_entries_balanced': 'كل قيد مع مجموع مدينه ودائنه وعدد سطوره',
        'analytics.v_stock_movements': 'حركات المخزون والرصيد بعد كل حركة',
        'analytics.v_products': 'الأصناف والأسعار والتكلفة والرصيد وحد الطلب',
        'analytics.v_customers': 'العملاء وحدود الائتمان',
        'analytics.v_sales_returns': 'المرتجعات',
      },
      isolation: 'كل استعلام في هذه الطبقة يبدأ بشرط company_id = الشركة الحالية من التوكن. لا يوجد استعلام بلا هذا الشرط، والوصول لشركة أخرى يُختبر في الاختبارات.',
      freshness: 'الطبقة تقرأ مباشرة من نفس الجداول التي يكتب فيها النظام، بلا نسخ ولا جدولة: أي فاتورة تُرحّل تظهر في التحليل في الطلب التالي (الكاش ٦٠-٣٠٠ ثانية حسب التقرير).',
      models: 'كل توقّع يُقاس على بيانات لم يرها النموذج (تقسيم زمني) ويُقارن بخط أساس. التفاصيل في docs/ANALYTICS.md.',
    };
  }
}

/** Daily series of one product's net quantity, zero-filled so a quiet day is a real zero. */
function dailySeries(rows: { date: string; quantity: number }[], from: string, to: string): Point[] {
  const byDay = new Map<string, number>();
  for (const r of rows) {
    const d = dayKey(r.date);
    if (d < from || d > to) continue;
    byDay.set(d, (byDay.get(d) || 0) + Number(r.quantity));
  }
  const out: Point[] = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < 1200) {
    out.push({ date: cur, value: round(byDay.get(cur) || 0, 3) });
    cur = addDays(cur, 1);
  }
  return out;
}
