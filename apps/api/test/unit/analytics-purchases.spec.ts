import { PurchaseFact, PurchaseLineFact, purchasesReport, stockMovementSeries } from '../../src/modules/analytics/engine/segments';
import { isoWeekStart } from '../../src/modules/analytics/engine/forecast';

const inv = (over: Partial<PurchaseFact> = {}): PurchaseFact => ({
  id: 'p1', number: 'PINV-1', supplierId: 's1', supplierName: 'شركة الشرق', date: '2026-12-01', total: 1140, net: 1000, tax: 140, ...over,
});
const line = (over: Partial<PurchaseLineFact> = {}): PurchaseLineFact => ({
  purchaseId: 'p1', date: '2026-12-01', supplierId: 's1', supplierName: 'شركة الشرق',
  productId: 'prod1', sku: 'SKU-1', productName: 'شاشة', category: 'إلكترونيات', quantity: 10, net: 600, ...over,
});

describe('purchases report', () => {
  it('adds up purchases, shares and buckets, with shares that reach 100%', () => {
    const report = purchasesReport({
      invoices: [inv(), inv({ id: 'p2', number: 'PINV-2', supplierId: 's2', supplierName: 'مصنع العبور', net: 500, tax: 70, total: 570, date: '2026-12-08' })],
      lines: [line(), line({ purchaseId: 'p2', supplierId: 's2', supplierName: 'مصنع العبور', productId: 'prod2', sku: 'SKU-2', productName: 'ماوس', category: 'مستلزمات', quantity: 4, net: 500 })],
      bucket: isoWeekStart,
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(report.empty).toBe(false);
    expect(report.reason).toBeNull();
    expect(report.totals.purchases).toBe(1500);
    expect(report.totals.invoices).toBe(2);
    expect(report.totals.suppliers).toBe(2);
    expect(report.totals.averageInvoice).toBe(750);
    expect(report.bySupplier.map((s) => s.name)).toEqual(['شركة الشرق', 'مصنع العبور']);
    expect(Math.round(report.bySupplier.reduce((sum, s) => sum + s.sharePct, 0))).toBe(100);
    expect(report.byCategory.length).toBe(2);
    expect(report.series.length).toBe(2);
    expect(report.series[0].key < report.series[1].key).toBe(true);
    expect(report.topItems[0].name).toBe('شاشة');
  });

  it('says the period is empty, with the reason and the dates, instead of showing zeros', () => {
    const report = purchasesReport({ invoices: [], lines: [], bucket: isoWeekStart, from: '2026-11-01', to: '2026-11-30' });
    expect(report.empty).toBe(true);
    expect(report.reason).toContain('2026-11-01');
    expect(report.reason).toContain('2026-11-30');
    expect(report.totals.purchases).toBe(0);
    expect(report.series).toEqual([]);
    expect(report.bySupplier).toEqual([]);
  });
});

describe('stock movement series', () => {
  it('separates what came in from what went out, per week, and keeps the net', () => {
    const series = stockMovementSeries(
      [
        { date: '2026-12-01', quantity: 100 },
        { date: '2026-12-02', quantity: -30 },
        { date: '2026-12-09', quantity: 50 },
        { date: '2026-12-10', quantity: -70 },
      ],
      isoWeekStart,
    );
    expect(series.length).toBe(2);
    expect(series[0].inbound).toBe(100);
    expect(series[0].outbound).toBe(30);
    expect(series[0].net).toBe(70);
    expect(series[1].net).toBe(-20);
  });

  it('returns nothing for no movements rather than a zero row', () => {
    expect(stockMovementSeries([], isoWeekStart)).toEqual([]);
  });
});
