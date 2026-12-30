/**
 * The interface language. English is the default; Arabic is kept whole behind the switch.
 *
 * The dictionary is keyed by the Arabic source string, so every screen keeps its original
 * Arabic text in place and a key that has no translation yet falls back to that Arabic
 * rather than to a broken label. `dir` follows the language, so RTL keeps working exactly
 * as it did when the app was Arabic-only.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const EN: Record<string, string> = {
    'لوحة التحكم': 'Dashboard',
    'الشركات': 'Companies',
    'المستخدمون': 'Users',
    'الأدوار والصلاحيات': 'Roles and permissions',
    'العملاء': 'Customers',
    'الموردون': 'Suppliers',
    'الأصناف': 'Products',
    'فواتير المبيعات': 'Sales invoices',
    'فواتير الشراء': 'Purchase invoices',
    'مرتجعات المبيعات': 'Sales returns',
    'التحصيلات': 'Collections',
    'المخزون والحركات': 'Inventory and movements',
    'دليل الحسابات': 'Chart of accounts',
    'القيود اليومية': 'Journal entries',
    'التقارير المالية': 'Financial reports',
    'تحليل البيانات': 'Analytics',
    'سجل النشاط': 'Activity log',
    'حالة النظام': 'System status',
    'تسجيل الخروج': 'Sign out',
    'القائمة': 'Menu',
    'عربي': 'Arabic',
    'إنجليزي': 'English',
    'مسودة': 'Draft',
    'مرحلة': 'Posted',
    'مدفوعة جزئًيا': 'Part-paid',
    'مدفوعة': 'Paid',
    'ملغاة': 'Cancelled',
    'معكوسة': 'Void',
    'لا توجد بيانات': 'No data',
    'نظام الشركة': 'Company system',
    'المبيعات والمحاسبة والتقارير': 'Sales, accounting and reports',
    'البريد الإلكتروني': 'Email',
    'كلمة المرور': 'Password',
    'تسجيل الدخول': 'Sign in',
    'حساب تجريبي للقراءة فقط: demo.viewer@erp.local': 'Read-only demo account: demo.viewer@erp.local',
    'كلمة المرور: ReadOnly-2026-Viewer': 'Password: ReadOnly-2026-Viewer',
    'بيانات تجريبية بالكامل: هذا الحساب يقرأ فقط ولا يضيف أو يعدّل أو يعتمد أي شيء.': 'Entirely demo data: this account only reads; it cannot add, edit or approve anything.',
    'تم إنشاء العميل': 'Customer created',
    'عميل جديد': 'New customer',
    'ابحث باسم العميل': 'Search by customer name',
    'الكود': 'Code',
    'الاسم': 'Name',
    'الهاتف': 'Phone',
    'البريد': 'Email',
    'حد الائتمان': 'Credit limit',
    'إضافة عميل': 'Add a customer',
    'اسم العميل': 'Customer name',
    'العنوان': 'Address',
    'الرقم الضريبي': 'Tax number',
    'حفظ': 'Save',
};

export type Lang = 'en' | 'ar';

interface I18nValue {
    lang: Lang;
    setLang: (lang: Lang) => void;
    t: (arabic: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

function readLang(): Lang {
    if (typeof window === 'undefined') return 'en';
    const fromQuery = new URLSearchParams(window.location.search).get('lang');
    const stored = window.localStorage.getItem('erp.lang');
    const value = (fromQuery || stored || 'en').toLowerCase();
    return value === 'ar' ? 'ar' : 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
    const [lang, setLangState] = useState<Lang>(readLang);

    useEffect(() => {
        document.documentElement.lang = lang;
        document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
        window.localStorage.setItem('erp.lang', lang);
    }, [lang]);

    const setLang = useCallback((next: Lang) => setLangState(next), []);
    const t = useCallback((arabic: string) => (lang === 'en' ? EN[arabic] ?? arabic : arabic), [lang]);

    const value = useMemo<I18nValue>(() => ({ lang, setLang, t }), [lang, setLang, t]);
    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
    const value = useContext(I18nContext);
    if (!value) throw new Error('useI18n must be used inside LanguageProvider');
    return value;
}

/** The switch itself: one button that names the language it will switch to. */
export function LanguageSwitch({ className }: { className?: string }) {
    const { lang, setLang } = useI18n();
    const next: Lang = lang === 'ar' ? 'en' : 'ar';
    return (
        <button
            type="button"
            onClick={() => setLang(next)}
            aria-label={next === 'ar' ? 'Switch the interface to Arabic' : 'Switch the interface to English'}
            className={className ?? 'rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50'}
        >
            {next === 'ar' ? 'العربية' : 'English'}
        </button>
    );
}
