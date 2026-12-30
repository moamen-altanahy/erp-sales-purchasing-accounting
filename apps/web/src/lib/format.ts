// Amounts, dates and plain numbers are rendered inside RTL cards and table cells.
// Without an explicit LTR isolate the bidi algorithm reorders the groups and the
// decimal part, so 1,491,200.00 shows up as 00,1,491,200. Every number this file
// formats is wrapped in U+2066 (LRI) ... U+2069 (PDI); the currency symbol stays
// outside the isolate so it keeps its place on the RTL side.
const isolate = (text: string) => `\u2066${text}\u2069`;

// Digits follow the language: English reads Western digits, Arabic reads Arabic-Indic ones. The
// locale is set once by the language provider, so every amount, count and date on the screen
// changes with the switch instead of staying in the other language's numerals.
let numberLocale = 'en-US';
export const setNumberLocale = (lang: string) => {
    numberLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
};

const currencySymbol = (currency: string) => {
    const parts = new Intl.NumberFormat(numberLocale, {
        style: 'currency',
        currency,
    }).formatToParts(0);

    return parts.find((part) => part.type === 'currency')?.value || currency;
};

export const money = (value: number | string, currency = 'EGP') => {
    const amount = new Intl.NumberFormat(numberLocale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number(value || 0));

    return `${isolate(amount)} ${currencySymbol(currency)}`;
};

export const number = (value: number | string, digits = 2) =>
    isolate(
        new Intl.NumberFormat(numberLocale, {
            maximumFractionDigits: digits,
        }).format(Number(value || 0)),
    );

export const date = (value?: string | Date) =>
    value ? isolate(new Intl.DateTimeFormat(numberLocale === 'ar-EG' ? 'ar-EG' : 'en-GB').format(new Date(value))) : '-';

export const today = () => new Date().toISOString().slice(0, 10);

export const monthStart = () => {
    const d = new Date();

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

export const statusClass: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-700',
    posted: 'bg-blue-100 text-blue-700',

    partially_paid: 'bg-amber-100 text-amber-700',
    paid: 'bg-green-100 text-green-700',
    cancelled: 'bg-red-100 text-red-700',
    void: 'bg-red-100 text-red-700',
};
