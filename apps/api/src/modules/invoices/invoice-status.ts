import { InvoiceStatus } from './invoice.entity';

/** Status of a non-draft, non-cancelled invoice from its money fields. */
export function settledStatus(total: number, paid: number, returned: number): InvoiceStatus {
  const due = Math.round((Number(total) - Number(returned)) * 100) / 100;
  const p = Math.round(Number(paid) * 100) / 100;
  if (Number(returned) > 0 && due <= 0.009 && p <= 0.009) return 'returned';
  if (p >= due - 0.009) return 'paid';
  if (p > 0.009) return 'partially_paid';
  return 'posted';
}
