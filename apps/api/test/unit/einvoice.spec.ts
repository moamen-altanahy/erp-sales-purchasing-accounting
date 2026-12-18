import { einvoicePayload } from '../../src/modules/invoices/einvoice';

const invoice = {
    id: 'inv-1',
    number: 'INV-0001',
    date: '2026-12-01',
    customer: { name: 'Nile Customer', taxNumber: '123456789' },
    subtotal: 100,
    discountTotal: 0,
    taxTotal: 14,
    total: 114,
    items: [
        { description: 'Widget', productId: 'p1', quantity: 2, unitPrice: 50, discountAmount: 0, lineTotal: 100, taxRate: 14 },
    ],
};

describe('einvoicePayload', () => {
    const doc = einvoicePayload(invoice, { name: 'Nile Trading', currency: 'EGP' });

    it('builds an ETA invoice document of type I', () => {
        expect(doc.documentType).toBe('I');
        expect(doc.documentTypeVersion).toBe('1.0');
    });

    it('marks the document as unsigned and unsubmitted', () => {
        expect(doc._meta.signed).toBe(false);
        expect(doc._meta.submitted).toBe(false);
    });

    it('numbers the lines from 1', () => {
        expect(doc.invoiceLines[0].invoiceLineNumber).toBe('1');
    });

    it('uses the company currency', () => {
        expect(doc.invoiceLines[0].unitValue.currencySold).toBe('EGP');
    });

    it('carries the invoice total into the document', () => {
        expect(doc.totalAmount).toBeCloseTo(114, 2);
    });

    it('carries the tax total', () => {
        expect(doc.totalTaxAmount).toBeCloseTo(14, 2);
    });
});
