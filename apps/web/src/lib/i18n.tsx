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
    'ملخص الأداء المالي والمبيعات': 'Financial and sales performance at a glance',
    'الخادم مشغول الآن، لم تُحمّل الأرقام': 'The server is busy right now, the figures did not load',
    'تعذر تحميل أرقام اللوحة': 'The dashboard figures could not be loaded',
    'طلبات كثيرة في وقت واحد من نفس الشبكة. انتظر لحظة ثم أعد المحاولة.': 'Too many requests at once from the same network. Wait a moment and try again.',
    'لم يصل رد من الخادم.': 'No answer came back from the server.',
    'جارٍ إعادة المحاولة…': 'Retrying…',
    'إعادة المحاولة': 'Try again',
    'مبيعات الشهر': 'Sales this month',
    'المبالغ المستحقة': 'Amounts due',
    'فواتير الشهر': 'Invoices this month',
    'عملاء نشطون': 'Active customers',
    'يوجد {n} صنف وصل إلى حد إعادة الطلب.': 'items have reached the reorder point.',
    'المبيعات خلال 30 يوًما': 'Sales over 30 days',
    'الأصناف الأعلى مبيًعا': 'Best-selling products',
    'قطعة': 'units',
    'أحدث الفواتير': 'Latest invoices',
    'الرقم': 'Number',
    'العميل': 'Customer',
    'التاريخ': 'Date',
    'الإجمالي': 'Total',
    'الحالة': 'Status',
    'تم ترحيل الفاتورة والقيد المحاسبي': 'The invoice and its journal entry were posted',
    'فاتورة جديدة': 'New invoice',
    'رقم الفاتورة': 'Invoice no.',
    'المدفوع': 'Paid',
    'إجراء': 'Action',
    'ترحيل الفاتورة وخصم المخزون؟': 'Post the invoice and take the stock out?',
    'ترحيل': 'Post',
    'تم إنشاء الصنف': 'Product created',
    'الأسعار والتكلفة والمخزون': 'Prices, cost and stock',
    'صنف جديد': 'New product',
    'الصنف': 'Product',
    'التصنيف': 'Category',
    'سعر البيع': 'Sale price',
    'التكلفة': 'Cost',
    'الرصيد': 'Balance',
    'إضافة صنف': 'Add a product',
    'اسم الصنف': 'Product name',
    'الوحدة': 'Unit',
    'رصيد البداية': 'Opening stock',
    'حد إعادة الطلب': 'Reorder level',
    'الضريبة %': 'Tax %',
    'تم إضافة المورد': 'Supplier added',
    'بيانات الموردين المستخدمة في فواتير الشراء': 'Supplier details used on purchase invoices',
    'مورد جديد': 'New supplier',
    'التصنيف ': 'Category',
    'القيود اليدوية والتلقائية الناتجة عن الفواتير والتحصيل': 'Manual entries and the automatic ones from invoices and collections',
    'مدين': 'Debit',
    'دائن': 'Credit',
    'الحساب': 'Account',
    'البيان': 'Description',
    'تم تنزيل نسخة احتياطية من بيانات الشركة': 'A backup of the company data was downloaded',
    'كل عمليات الإضافة والتعديل والترحيل مسجلة هنا': 'Every add, edit and post is recorded here',
    'نسخة احتياطية (JSON)': 'Backup (JSON)',
    'المستخدم': 'User',
    'العملية': 'Action',
    'النوع': 'Type',
    'التفاصيل': 'Details',
    'تم إنشاء الدور': 'Role created',
    'دور جديد': 'New role',
    'نظام': 'System',
    'صالحية': 'permissions',
    'إنشاء دور': 'Create a role',
    'اسم الدور': 'Role name',
    'تم إنشاء المستخدم': 'User created',
    'المستخدمون وحالات حساباتهم': 'Users and the state of their accounts',
    'مستخدم جديد': 'New user',
    'الدور': 'Role',
    'نشط': 'Active',
    'موقوف': 'Suspended',
    'آخر دخول': 'Last sign-in',
    'إضافة مستخدم': 'Add a user',
    'اختر الدور': 'Choose a role',
    'أصول': 'Assets',
    'خصوم': 'Liabilities',
    'حقوق ملكية': 'Equity',
    'إيرادات': 'Revenue',
    'مصروفات': 'Expenses',
    'رقم الحساب': 'Account no.',
    'اسم الحساب': 'Account name',
    'مجموعة': 'Group',
    'حساب حركة': 'Posting account',
    'تم إنشاء الشركة': 'Company created',
    'إدارة الشركات داخل النظام': 'Companies managed inside the system',
    'شركة جديدة': 'New company',
    'اسم الشركة': 'Company name',
    'العملة': 'Currency',
    'نشطة': 'Active',
    'موقوفة': 'Suspended',
    'إضافة شركة': 'Add a company',
    'الاسم القانوني': 'Legal name',
    'تم تسجيل التحصيل والقيد المحاسبي': 'The collection and its journal entry were recorded',
    'التحصيالت': 'Collections',
    'سند قبض': 'Receipt voucher',
    'رقم السند': 'Voucher no.',
    'الفاتورة': 'Invoice',
    'المبلغ': 'Amount',
    'الطريقة': 'Method',
    'ملغي': 'Cancelled',
    'ساري': 'In force',
    'تسجيل سند قبض': 'Record a receipt voucher',
    'اختر الفاتورة': 'Choose the invoice',
    'متبقي': 'remaining',
    'طريقة الدفع': 'Payment method',
    'نقدي': 'Cash',
    'تحويل بنكي': 'Bank transfer',
    'بطاقة': 'Card',
    'شيك': 'Cheque',
    'المرجع': 'Reference',
    'حفظ وترحيل': 'Save and post',
    'تم حفظ فاتورة الشراء كمسودة': 'The purchase invoice was saved as a draft',
    'تم ترحيل فاتورة الشراء وتحديث المخزون والتكلفة': 'The purchase invoice was posted and stock and cost updated',
    'تم إلغاء فاتورة الشراء': 'The purchase invoice was cancelled',
    'تم تسجيل الدفعة للمورد': 'The payment to the supplier was recorded',
    'شراء الأصناف من الموردين، مع تحديث المخزون ومتوسط التكلفة عند الترحيل': 'Buying products from suppliers, with stock and average cost updated on posting',
    'فاتورة شراء': 'Purchase invoice',
    'المورد': 'Supplier',
    'إجراءات': 'Actions',
    'سداد': 'Pay',
    'إلغاء': 'Cancel',
    'فاتورة شراء جديدة': 'New purchase invoice',
    'اختر المورد': 'Choose the supplier',
    'مرجع المورد': 'Supplier reference',
    'ملاحظات': 'Notes',
    'اختر الصنف': 'Choose the product',
    'سطر': 'Line',
    'حفظ المسودة': 'Save the draft',
    'سداد للمورد': 'Payment to the supplier',
    'تسجيل الدفعة': 'Record the payment',
    'بنك': 'Bank',
    'تم تسجيل المرتجع وعكس القيد وتحديث المخزون': 'The return was recorded, the entry reversed and stock updated',
    'إرجاع أصناف من فاتورة مرحلة، مع إشعار دائن وعكس المخزون والتكلفة': 'Returning products from a posted invoice, with a credit note and the stock and cost reversed',
    'مرتجع جديد': 'New return',
    'المردود': 'Refunded',
    'السبب': 'Reason',
    'مرتجع مبيعات': 'Sales return',
    'طريقة رد المبلغ': 'Refund method',
    'مرتجع سابق': 'Previously returned',
    'كمية الإرجاع': 'Return quantity',
    'تسجيل المرتجع': 'Record the return',
    'الكمية': 'Quantity',
    'تم حفظ الفاتورة كمسودة': 'The invoice was saved as a draft',
    'فاتورة مبيعات جديدة': 'New sales invoice',
    'ُتحفظ كمسودة ثم ُترّحل من شاشة الفواتير': 'Saved as a draft, then posted from the invoices screen',
    'اختر العميل': 'Choose the customer',
    'تاريخ الاستحقاق': 'Due date',
    'السعر': 'Price',
    'الخصم': 'Discount',
    'متاح': 'in stock',
    'إضافة بند': 'Add a line',
    'الإجمالي قبل الخصم': 'Total before discount',
    'خصم إضافي': 'Extra discount',
    'إجمالي الخصم': 'Total discount',
    'الضريبة التقديرية': 'Estimated tax',
    'الصافي': 'Net',
    'رصيد افتتاحي': 'Opening balance',
    'بيع': 'Sale',
    'إلغاء بيع': 'Sale cancelled',
    'مرتجع بيع': 'Sale return',
    'شراء': 'Purchase',
    'إلغاء شراء': 'Purchase cancelled',
    'تسوية جرد': 'Stock adjustment',
    'تم تسجيل تسوية الجرد': 'The stock adjustment was recorded',
    'كل حركة مخزون مسجلة، مع تقييم المخزون وتسوية الجرد': 'Every stock movement recorded, with the stock valuation and the adjustment',
    'حركات المخزون': 'Stock movements',
    'تقييم المخزون': 'Stock valuation',
    'الرصيد بعد': 'Balance after',
    'إجمالي قيمة المخزون': 'Total stock value',
    'القيمة': 'Value',
    'الكمية (+ إضافة / - خصم)': 'Quantity (+ add / - take)',
    'حفظ التسوية': 'Save the adjustment',
    "شجرة الحسابات الافتراضية للشركة": "The company's default chart of accounts",
    'محاولة قراءة المستخدمين بحساب للقراءة فقط': 'Reading the users with a read-only account',
    'ثماني محاولات على مسار محدود بخمس في الدقيقة': 'Eight attempts on a route limited to five a minute',
    'الحد ردّ فعلاً بـ 429': 'the limit really answered 429',
    'لم يُبلغ الحد بعد': 'the limit has not been reached yet',
    'زيارة من صفحة التجربة': 'a visit from the demo page',
    'تجربة موجّهة': 'Guided demo',
    'بيئة تجربة — ليست بياناتك': 'Demo environment, not your data',
    'كل زر هنا ينادي الواجهة الحقيقية بنفس الصلاحيات والحدود المستخدمة في النظام. لا يكتب شيئًا من بيانات العمل،': 'Every button here calls the real API with the same permissions and limits the system uses. It writes none of the business data,',
    'وأقصى ما يفعله هو صف في سجل التدقيق.': 'and the most it does is a row in the audit log.',
    '١. محاولة عمل لا تسمح به الصلاحية': '1. An action the permission does not allow',
    'جرّب الرفض': 'Try the refusal',
    'يسجّل الدخول بحساب للقراءة فقط ثم يطلب قائمة المستخدمين.': 'Signs in with a read-only account, then asks for the user list.',
    '٢. تجاوز حد الطلبات': '2. Going past the request limit',
    'جرّب الحد': 'Try the limit',
    'مسار /api/demo/ping محدود بخمسة طلبات في الدقيقة، فيرد 429.': '/api/demo/ping is limited to five requests a minute, so it answers 429.',
    '٣. بيانات غير صحيحة': '3. Invalid data',
    'أرسل بيانات خاطئة': 'Send invalid data',
    'بريد غير صالح وكلمة مرور قصيرة: التحقق يرد 400 مع الرسائل.': 'An invalid email and a short password: validation answers 400 with the messages.',
    '٤. سجل التدقيق': '4. Audit log',
    'اكتب صفًا ثم شاهده يظهر في السجل نفسه الذي يقرأه مدير النظام.': 'Write a row and watch it appear in the same log the system manager reads.',
    'جارٍ الكتابة…': 'Writing…',
    'اكتب صفًا في السجل': 'Write a row in the log',
    'الإجراء': 'Action',
    'ملاحظة': 'Note',
    'الوقت': 'Time',
    '٥. النسخ الاحتياطي والتوثيق': '5. Backup and documentation',
    'نتيجة اختبار الاستعادة الحقيقي وأرقام الاختبارات والتغطية على': 'The real restore drill result, the test counts and coverage are on',
    'صفحة الحالة': 'the status page',
    'ومرجع الواجهات على': 'and the API reference is at',
    'جارٍ…': 'Working…',
    'النتيجة:': 'Result:',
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
