export const money = (value: number | string, currency = 'EGP') =>
     new Intl.NumberFormat('ar-EG', {
        style: 'currency',
        currency,
        maximumFractionDigits: 2,
     }).format(Number(value || 0));

export const number = (value: number | string, digits = 2) =>
     new Intl.NumberFormat('ar-EG', {
        maximumFractionDigits: digits,
     }).format(Number(value || 0));

export const date = (value?: string | Date) =>
     value ? new Intl.DateTimeFormat('ar-EG').format(new Date(value)) : '-';

export const today = () => new Date().toISOString().slice(0, 10);

export const monthStart = () => {
     const d = new Date();

     return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

export const statusText: Record<string, string> = {
     draft: 'مسودة',
     posted: 'مرحلة',
     partially_paid: 'مدفوعة جزئًيا',

     paid: 'مدفوعة',
     cancelled: 'ملغاة',
     void: 'معكوسة',
};

export const statusClass: Record<string, string> = {
     draft: 'bg-slate-100 text-slate-700',
     posted: 'bg-blue-100 text-blue-700',

     partially_paid: 'bg-amber-100 text-amber-700',
     paid: 'bg-green-100 text-green-700',
     cancelled: 'bg-red-100 text-red-700',
     void: 'bg-red-100 text-red-700',
};
