import { settledStatus } from '../../src/modules/invoices/invoice-status';

describe('settledStatus', () => {
    it('is posted when nothing is paid', () => {
        expect(settledStatus(1000, 0, 0)).toBe('posted');
    });

    it('is partially_paid after a partial payment', () => {
        expect(settledStatus(1000, 400, 0)).toBe('partially_paid');
    });

    it('is paid when the payment equals the total', () => {
        expect(settledStatus(1000, 1000, 0)).toBe('paid');
    });

    it('is paid when the payment is short by less than a cent (rounding)', () => {
        expect(settledStatus(1000, 999.995, 0)).toBe('paid');
    });

    it('is returned when everything was returned and nothing paid', () => {
        expect(settledStatus(1000, 0, 1000)).toBe('returned');
    });

    it('stays partially_paid when part was returned and part paid', () => {
        expect(settledStatus(1000, 500, 200)).toBe('partially_paid');
    });

    it('is paid when the paid amount covers the total after a return', () => {
        expect(settledStatus(1000, 800, 200)).toBe('paid');
    });

    it('treats a zero invoice as paid', () => {
        expect(settledStatus(0, 0, 0)).toBe('paid');
    });

    it('handles string amounts from the database driver', () => {
        expect(settledStatus('250.50' as any, '250.50' as any, '0' as any)).toBe('paid');
    });
});
