import {
  SaleLineFact, aging, abcByProduct, collectionPriorities, compareTotals, detectAnomalies,
  marginBy, netOf, profitOf, rfm, totals,
} from '../../src/modules/analytics/engine/segments';

function line(over: Partial<SaleLineFact> = {}): SaleLineFact {
  return {
    invoiceId: 'i1', invoiceNumber: 'INV-1', date: '2026-11-01', status: 'posted',
    customerId: 'c1', customerName: 'عميل أول', customerCode: 'CUST-0001',
    productId: 'p1', productName: 'شاشة', sku: 'SKU-0001', category: 'إلكترونيات',
    quantity: 2, unitPrice: 100, net: 200, tax: 28, cost: 120, returnedQty: 0, returnedNet: 0, returnedCost: 0,
    ...over,
  };
}

describe('analytics segments', () => {
  it('computes net revenue, cost and margin after returns', () => {
    const lines = [
      line(),
      line({ invoiceId: 'i2', quantity: 1, unitPrice: 100, net: 100, tax: 14, cost: 60, returnedQty: 1, returnedNet: 100, returnedCost: 60 }),
    ];
    const t = totals(lines);
    expect(t.revenue).toBe(200);
    expect(t.cost).toBe(120);
    expect(t.profit).toBe(80);
    expect(t.marginPct).toBe(40);
    expect(t.returns).toBe(100);
    expect(t.invoiceCount).toBe(2);
    expect(netOf(lines[0])).toBe(200);
    expect(profitOf(lines[0])).toBe(80);
  });

  it('returns null margin instead of zero when there is no revenue', () => {
    expect(totals([]).marginPct).toBeNull();
  });

  it('compares two periods: real arithmetic on a real base, nothing on a thin or empty one', () => {
    const three = (net: number, prefix: string) =>
      [1, 2, 3].map((i) => line({ invoiceId: `${prefix}${i}`, net, cost: net / 2 }));

    // A base of one invoice is not a base: the page showed +98,668% from exactly this shape.
    const thin = compareTotals([line({ net: 123460, cost: 60000 })], [line({ net: 125, cost: 60 })]);
    expect(thin.comparable).toBe(false);
    expect(thin.change.revenue).toBeNull();
    expect(thin.reason.length).toBeGreaterThan(20);

    // Three against three is a real comparison, and the percentage is the arithmetic one.
    const doubled = compareTotals(three(200, 'c'), three(100, 'p'));
    expect(doubled.comparable).toBe(true);
    expect(doubled.change.revenue).toBe(100);
    const halved = compareTotals(three(150, 'c2'), three(100, 'p2'));
    expect(halved.change.revenue).toBe(50);
    expect(halved.change.marginPct).toBe(0);

    // Nothing before is still nothing, not a division by zero.
    const empty = compareTotals([line()], []);
    expect(empty.comparable).toBe(false);
    expect(empty.change.revenue).toBeNull();
  });

  it('refuses a percentage change when the previous window is too thin to mean anything', () => {
    const thin = compareTotals(
      [line({ net: 123460, cost: 60000 })],
      [line({ net: 125, cost: 60 })],
    );
    expect(thin.comparable).toBe(false);
    expect(thin.change.revenue).toBeNull();
    expect(thin.reason).toContain('فاتورة');
    const solid = compareTotals(
      [line({ invoiceId: 'a', net: 200 }), line({ invoiceId: 'b', net: 200 }), line({ invoiceId: 'c', net: 200 })],
      [line({ invoiceId: 'd', net: 100 }), line({ invoiceId: 'e', net: 100 }), line({ invoiceId: 'f', net: 100 })],
    );
    expect(solid.comparable).toBe(true);
    expect(solid.change.revenue).toBe(100);
  });

  it('classifies products A/B/C by cumulative value and always covers 100%', () => {
    const lines = [
      ...Array.from({ length: 8 }, (_, i) => line({ productId: `big${i}`, productName: `كبير ${i}`, net: 1000, cost: 600 })),
      ...Array.from({ length: 10 }, (_, i) => line({ productId: `mid${i}`, productName: `متوسط ${i}`, net: 100, cost: 60 })),
      ...Array.from({ length: 20 }, (_, i) => line({ productId: `small${i}`, productName: `صغير ${i}`, net: 10, cost: 6 })),
    ];
    const result = abcByProduct(lines, 'revenue');
    expect(result.rows.length).toBe(38);
    expect(result.summary.A.items).toBeGreaterThan(0);
    expect(result.summary.C.items).toBeGreaterThan(0);
    expect(result.summary.A.value + result.summary.B.value + result.summary.C.value).toBeCloseTo(9200, 2);
    expect(result.rows[result.rows.length - 1].cumulativePct).toBeCloseTo(100, 2);
    expect(result.rows[0].class).toBe('A');
  });

  it('ranks ABC by profit and by movement as well as by revenue', () => {
    const lines = [line({ productId: 'a', net: 1000, cost: 990, quantity: 1 }), line({ productId: 'b', net: 500, cost: 100, quantity: 50 })];
    expect(abcByProduct(lines, 'profit').rows[0].key).toBe('b');
    expect(abcByProduct(lines, 'movement').rows[0].key).toBe('b');
    expect(abcByProduct(lines, 'revenue').rows[0].key).toBe('a');
  });

  it('scores RFM within the company and names a segment with an action for each customer', () => {
    const lines = [
      line({ customerId: 'c1', customerName: 'وفي', date: '2026-12-01', invoiceId: 'i1' }),
      line({ customerId: 'c1', customerName: 'وفي', date: '2026-12-10', invoiceId: 'i2' }),
      line({ customerId: 'c2', customerName: 'خامل', date: '2026-01-05', invoiceId: 'i3', net: 50, cost: 30 }),
    ];
    const result = rfm(lines, '2026-12-20');
    expect(result.rows.length).toBe(2);
    const active = result.rows.find((r) => r.customerId === 'c1')!;
    const idle = result.rows.find((r) => r.customerId === 'c2')!;
    expect(active.r).toBeGreaterThan(idle.r);
    expect(active.f).toBeGreaterThan(idle.f);
    expect(active.score).toBeGreaterThan(idle.score);
    expect(active.action.length).toBeGreaterThan(5);
    expect(Object.keys(result.summary).length).toBeGreaterThan(0);
  });

  it('puts receivables in the right aging bucket', () => {
    const invoices = [
      { id: 'a', number: 'A', customerId: 'c1', date: '2026-12-01', dueDate: '2026-12-25', status: 'posted', total: 100, paidAmount: 0, returnedAmount: 0, taxTotal: 14, net: 86 },
      { id: 'b', number: 'B', customerId: 'c1', date: '2026-09-01', dueDate: '2026-10-01', status: 'partially_paid', total: 200, paidAmount: 50, returnedAmount: 0, taxTotal: 28, net: 172 },
      { id: 'c', number: 'C', customerId: 'c2', date: '2026-06-01', dueDate: '2026-06-15', status: 'posted', total: 300, paidAmount: 0, returnedAmount: 0, taxTotal: 42, net: 258 },
    ];
    const age = aging(invoices, '2026-12-20');
    expect(age.buckets.find((b) => b.key === 'not_due')!.amount).toBe(100);
    expect(age.buckets.find((b) => b.key === 'd61_90')!.amount).toBe(150);
    expect(age.buckets.find((b) => b.key === 'd90_plus')!.amount).toBe(300);
    expect(age.totalOpen).toBe(550);
    expect(age.overdue).toBe(450);
  });

  it('ranks collection priorities by money and age, and explains the rank', () => {
    const invoices = [
      { id: 'a', number: 'A', customerId: 'c1', date: '2026-09-01', dueDate: '2026-09-10', status: 'posted', total: 500, paidAmount: 0, returnedAmount: 0, taxTotal: 70, net: 430 },
      { id: 'b', number: 'B', customerId: 'c2', date: '2026-12-01', dueDate: '2026-12-05', status: 'posted', total: 5000, paidAmount: 0, returnedAmount: 0, taxTotal: 700, net: 4300 },
    ];
    const rows = collectionPriorities(invoices, '2026-12-20', [{ id: 'c1', code: 'C1', name: 'قديم' }, { id: 'c2', code: 'C2', name: 'جديد' }]);
    const old = rows.find((r) => r.customerId === 'c1')!;
    expect(old.oldestDaysLate).toBeGreaterThan(90);
    expect(old.score).toBeGreaterThan(0);
    expect(old.reason).toContain('فاتورة متأخرة');
  });

  it('computes true margin per product including discounts and returns', () => {
    const lines = [line({ net: 180, cost: 120, returnedNet: 0, returnedCost: 0 }), line({ productId: 'p2', productName: 'ماوس', net: 100, cost: 60, returnedNet: 20, returnedCost: 12 })];
    const rows = marginBy(lines, 'product');
    const screen = rows.find((r) => r.key === 'p1')!;
    expect(screen.revenue).toBe(180);
    expect(screen.profit).toBe(60);
    expect(screen.marginPct).toBeCloseTo(33.33, 1);
    expect(rows.find((r) => r.key === 'p2')!.returns).toBe(20);
  });

  it('finds a genuinely unusual day and a price far from the product median, and says why', () => {
    const dailyRevenue = Array.from({ length: 30 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, value: 1000 }));
    dailyRevenue[10].value = 9000;
    const lines = Array.from({ length: 12 }, (_, i) => line({ invoiceId: `i${i}`, unitPrice: 100, net: 100, cost: 60, quantity: 1 }));
    lines.push(line({ invoiceId: 'iweird', unitPrice: 20, net: 20, cost: 60, quantity: 1 }));
    const found = detectAnomalies({ dailyRevenue, lines, payments: [] });
    const day = found.find((a) => a.kind === 'sales_day');
    expect(day).toBeTruthy();
    expect(day!.value).toBe(9000);
    expect(day!.reason).toContain('أعلى');
    expect(found.some((a) => a.kind === 'price')).toBe(true);
  });

  it('does not flag anything on a flat, quiet series', () => {
    const dailyRevenue = Array.from({ length: 30 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, value: 1000 }));
    const lines = Array.from({ length: 12 }, (_, i) => line({ invoiceId: `i${i}` }));
    expect(detectAnomalies({ dailyRevenue, lines, payments: [] })).toEqual([]);
  });
});
