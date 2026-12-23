import { QualityDataset, runQualityChecks, summariseQuality } from '../../src/modules/analytics/engine/quality';

/**
 * The quality engine is the one place that decides whether a number on the analytics screen can be
 * trusted, so it is tested against a deliberately broken dataset: every check must find its own
 * defect, and a clean dataset must produce no high finding at all.
 */
function dataset(overrides: Partial<QualityDataset> = {}): QualityDataset {
  return {
    today: '2026-12-20',
    customers: [
      { id: 'c1', code: 'CUST-0001', name: 'شركة النيل', phone: '01000000001', email: 'a@x.com', creditLimit: 50000 },
      { id: 'c2', code: 'CUST-0002', name: 'مؤسسة الأمل', phone: '01000000002', email: 'b@x.com', creditLimit: 50000 },
    ],
    products: [
      { id: 'p1', sku: 'SKU-0001', name: 'شاشة', category: 'إلكترونيات', price: 100, cost: 60, stockQty: 50, reorderLevel: 10 },
      { id: 'p2', sku: 'SKU-0002', name: 'ماوس', category: 'إلكترونيات', price: 50, cost: 30, stockQty: 40, reorderLevel: 10 },
    ],
    invoices: [
      { id: 'i1', number: 'INV-1', customerId: 'c1', date: '2026-11-01', dueDate: '2026-11-16', status: 'posted', subtotal: 100, discount: 0, taxTotal: 14, total: 114, paidAmount: 0, returnedAmount: 0 },
      { id: 'i2', number: 'INV-2', customerId: 'c2', date: '2026-11-02', dueDate: '2026-11-17', status: 'paid', subtotal: 100, discount: 0, taxTotal: 14, total: 114, paidAmount: 114, returnedAmount: 0 },
    ],
    lines: [
      { id: 'l1', invoiceId: 'i1', productId: 'p1', quantity: 1, unitPrice: 100, unitCost: 60, discountAmount: 0, allocatedDiscount: 0, taxAmount: 14, lineTotal: 114, returnedQty: 0 },
      { id: 'l2', invoiceId: 'i2', productId: 'p2', quantity: 2, unitPrice: 50, unitCost: 30, discountAmount: 0, allocatedDiscount: 0, taxAmount: 14, lineTotal: 114, returnedQty: 0 },
    ],
    payments: [{ id: 'pay1', invoiceId: 'i2', customerId: 'c2', date: '2026-11-10', amount: 114, isCancelled: false }],
    entries: [
      { id: 'e1', number: 'JV-1', date: '2026-11-01', status: 'posted', totalDebit: 114, totalCredit: 114, sumDebit: 114, sumCredit: 114, sourceType: 'invoice', sourceId: 'i1', lineCount: 2 },
      { id: 'e2', number: 'JV-2', date: '2026-11-02', status: 'posted', totalDebit: 114, totalCredit: 114, sumDebit: 114, sumCredit: 114, sourceType: 'invoice', sourceId: 'i2', lineCount: 2 },
    ],
    movements: [
      { id: 'm1', productId: 'p1', type: 'opening', quantity: 50, balanceAfter: 50, date: '2026-01-01' },
      { id: 'm2', productId: 'p2', type: 'opening', quantity: 40, balanceAfter: 40, date: '2026-01-01' },
    ],
    returns: [],
    ...overrides,
  };
}

const types = (ds: QualityDataset) => runQualityChecks(ds).map((i) => i.type);
const find = (ds: QualityDataset, type: string) => runQualityChecks(ds).find((i) => i.type === type);

describe('data quality engine', () => {
  it('scores by kind of problem, so splitting a finding into rows does not move the score', () => {
    const one = dataset();
    one.products.push({ id: 'p3', sku: 'SKU-0003', name: 'لوحة مفاتيح', category: '', price: 80, cost: 50, stockQty: 10, reorderLevel: 5 });
    const two = dataset();
    two.products.push({ id: 'p3', sku: 'SKU-0003', name: 'لوحة مفاتيح', category: '', price: 80, cost: 50, stockQty: 10, reorderLevel: 5 });
    two.products.push({ id: 'p4', sku: 'SKU-0004', name: 'كاميرا', category: '', price: 80, cost: 50, stockQty: 10, reorderLevel: 5 });
    const a = summariseQuality(runQualityChecks(one), one);
    const b = summariseQuality(runQualityChecks(two), two);
    expect(a.score).toBe(b.score);
    // The record count still grows, because two records carry the problem.
    expect(b.problems).toBeGreaterThan(a.problems);
  });

  it('finds nothing high on a clean dataset', () => {
    const issues = runQualityChecks(dataset());
    expect(issues.filter((i) => i.severity === 'high')).toEqual([]);
  });

  it('detects a customer duplicated by name after trimming and case folding, and proposes a distinguishable name', () => {
    const ds = dataset();
    ds.customers.push({ id: 'c3', code: 'CUST-0003', name: '  شركة النيل ', phone: '01000000009', email: 'c@x.com', creditLimit: 50000 });
    const issue = find(ds, 'customer_duplicate_name');
    expect(issue).toBeTruthy();
    expect(issue!.count).toBe(1);
    expect(issue!.fixable).toBe(true);
    expect(issue!.fix!.after).toContain('CUST-0003');
    expect(issue!.fix!.entity).toBe('customer');
  });

  it('flags one phone number on two customers as a high-severity finding that is not auto-fixable', () => {
    const ds = dataset();
    ds.customers[1].phone = '01000000001';
    const issue = find(ds, 'customer_duplicate_phone');
    expect(issue!.severity).toBe('high');
    expect(issue!.fixable).toBe(false);
    expect(issue!.reviewOnly).toBe(true);
  });

  it('proposes a category for a product that has none, and a reorder level when it is zero', () => {
    const ds = dataset();
    ds.products[0].category = '';
    ds.products[1].reorderLevel = 0;
    expect(find(ds, 'product_missing_category')!.fix!.after).toBe('غير مصنف');
    expect(find(ds, 'product_reorder_missing')!.fix!.field).toBe('reorderLevel');
  });

  it('detects an invoice whose total does not match its own lines', () => {
    const ds = dataset();
    ds.invoices[0].total = 999;
    const issue = find(ds, 'invoice_total_mismatch');
    expect(issue!.severity).toBe('high');
    expect(issue!.fixable).toBe(false);
    expect(issue!.records[0].id).toBe('i1');
  });

  it('accepts the sales_invoice entry the invoice service really writes', () => {
    const ds = dataset();
    ds.entries[0].sourceType = 'sales_invoice';
    ds.entries[1].sourceType = 'sales_invoice';
    expect(find(ds, 'invoice_posted_without_entry')).toBeUndefined();
  });

  it('still flags an invoice that only has a COGS entry, which is not the sales entry', () => {
    const ds = dataset();
    ds.entries[0].sourceType = 'invoice_cogs';
    const issue = find(ds, 'invoice_posted_without_entry');
    expect(issue).toBeTruthy();
    expect(issue!.records[0].id).toBe('i1');
  });

  it('detects a posted invoice with no journal entry', () => {
    const ds = dataset();
    ds.entries = ds.entries.filter((e) => e.sourceId !== 'i1');
    const issue = find(ds, 'invoice_posted_without_entry');
    expect(issue!.count).toBe(1);
    expect(issue!.severity).toBe('high');
  });

  it('detects an unbalanced journal entry to the piastre and never offers to fix it', () => {
    const ds = dataset();
    ds.entries[0].sumCredit = 113.99;
    const issue = find(ds, 'entry_unbalanced');
    expect(issue!.severity).toBe('high');
    expect(issue!.fixable).toBe(false);
  });

  it('accepts a one-piastre difference in float noise but not a real imbalance', () => {
    const ds = dataset();
    ds.entries[0].sumDebit = 114.000001;
    expect(find(ds, 'entry_unbalanced')).toBeUndefined();
    ds.entries[0].sumDebit = 114.02;
    expect(find(ds, 'entry_unbalanced')).toBeTruthy();
  });

  it('detects a payment larger than its invoice, an impossible date and a return bigger than the sale', () => {
    const ds = dataset();
    ds.payments.push({ id: 'pay2', invoiceId: 'i1', customerId: 'c1', date: '2026-10-01', amount: 200, isCancelled: false });
    ds.lines[1].returnedQty = 5;
    expect(find(ds, 'payment_exceeds_invoice')!.severity).toBe('high');
    expect(find(ds, 'payment_before_invoice')).toBeTruthy();
    expect(find(ds, 'returned_more_than_sold')).toBeTruthy();
  });

  it('detects a negative stock balance and a product with negative stock', () => {
    const ds = dataset();
    ds.movements.push({ id: 'm3', productId: 'p1', type: 'sale', quantity: -60, balanceAfter: -10, date: '2026-11-05' });
    ds.products[0].stockQty = -10;
    expect(find(ds, 'stock_negative_balance')!.severity).toBe('high');
    expect(find(ds, 'product_negative_stock')!.count).toBe(1);
  });

  it('flags a future-dated invoice and an orphan line', () => {
    const ds = dataset();
    ds.invoices.push({ id: 'i9', number: 'INV-9', customerId: 'c1', date: '2027-01-01', dueDate: '2027-01-16', status: 'draft', subtotal: 100, discount: 0, taxTotal: 14, total: 114, paidAmount: 0, returnedAmount: 0 });
    ds.lines.push({ id: 'l9', invoiceId: 'i9', productId: 'gone', quantity: 1, unitPrice: 10, unitCost: 0, discountAmount: 0, allocatedDiscount: 0, taxAmount: 1, lineTotal: 11, returnedQty: 0 });
    expect(find(ds, 'invoice_date_in_future')!.count).toBe(1);
    expect(find(ds, 'invoice_line_orphan_product')!.count).toBe(1);
  });

  it('flags a price three times away from the product median only when there are enough lines to have a median', () => {
    const ds = dataset();
    const extra = [];
    for (let i = 0; i < 8; i++) {
      extra.push({ id: `lx${i}`, invoiceId: 'i1', productId: 'p1', quantity: 1, unitPrice: 100, unitCost: 60, discountAmount: 0, allocatedDiscount: 0, taxAmount: 14, lineTotal: 114, returnedQty: 0 });
    }
    ds.lines.push(...extra);
    ds.lines.push({ id: 'lwild', invoiceId: 'i2', productId: 'p1', quantity: 1, unitPrice: 900, unitCost: 60, discountAmount: 0, allocatedDiscount: 0, taxAmount: 126, lineTotal: 1026, returnedQty: 0 });
    const issue = find(ds, 'line_price_outlier');
    expect(issue).toBeTruthy();
    expect(issue!.records.some((r) => r.id === 'lwild')).toBe(true);
  });

  it('summarises by severity and keeps a score that falls as findings grow', () => {
    const clean = summariseQuality(runQualityChecks(dataset()), dataset());
    const dirtyDs = dataset();
    dirtyDs.invoices[0].total = 999;
    dirtyDs.products[0].stockQty = -5;
    const dirty = summariseQuality(runQualityChecks(dirtyDs), dirtyDs);
    expect(clean.score).toBeGreaterThan(dirty.score);
    expect(dirty.bySeverity.high).toBeGreaterThan(0);
    expect(clean.clean.length).toBeGreaterThan(20);
    expect(clean.checkedRecords).toBeGreaterThan(0);
  });

  it('caps the record list but keeps the true count', () => {
    const ds = dataset();
    for (let i = 0; i < 40; i++) {
      ds.customers.push({ id: `dup${i}`, code: `CUST-9${i}`, name: 'مؤسسة الأمل', phone: `0100001${i}`, email: `${i}@x.com`, creditLimit: 1000 });
    }
    const issue = find(ds, 'customer_duplicate_name')!;
    expect(issue.count).toBe(40);
    expect(issue.records.length).toBe(25);
    expect(issue.recordsTruncated).toBe(true);
  });
});
