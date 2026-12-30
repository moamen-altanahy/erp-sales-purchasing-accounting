import {
    BarChart3,
    BookOpen,
    Boxes,
    Building2,
    CreditCard,
    FileText,
    History,
    LayoutDashboard,
    Package,
    Receipt,
    ShieldCheck,
    ShoppingCart,
    Truck,
    Undo2,
    UserRound,
    Users,
    TrendingUp,
    X,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { LanguageSwitch, useI18n } from '../lib/i18n';

const menu = [
    { to: '/', label: 'لوحة التحكم', icon: LayoutDashboard, permission: 'dashboard.view' },  // i18n-key: rendered through t()
    { to: '/companies', label: 'الشركات', icon: Building2, permission: 'companies.read' },  // i18n-key: rendered through t()
    { to: '/users', label: 'المستخدمون', icon: Users, permission: 'users.read' },  // i18n-key: rendered through t()
    { to: '/roles', label: 'الأدوار والصلاحيات', icon: ShieldCheck, permission: 'roles.read' },  // i18n-key: rendered through t()
    { to: '/customers', label: 'العملاء', icon: UserRound, permission: 'customers.read' },  // i18n-key: rendered through t()
    { to: '/suppliers', label: 'الموردون', icon: Truck, permission: 'suppliers.read' },  // i18n-key: rendered through t()
    { to: '/products', label: 'الأصناف', icon: Package, permission: 'products.read' },  // i18n-key: rendered through t()
    { to: '/invoices', label: 'فواتير المبيعات', icon: Receipt, permission: 'invoices.read' },  // i18n-key: rendered through t()
    { to: '/purchases', label: 'فواتير الشراء', icon: ShoppingCart, permission: 'purchases.read' },  // i18n-key: rendered through t()
    { to: '/returns', label: 'مرتجعات المبيعات', icon: Undo2, permission: 'returns.read' },  // i18n-key: rendered through t()
    { to: '/payments', label: 'التحصيلات', icon: CreditCard, permission: 'payments.read' },  // i18n-key: rendered through t()
    { to: '/inventory', label: 'المخزون والحركات', icon: Boxes, permission: 'inventory.read' },  // i18n-key: rendered through t()
    { to: '/accounts', label: 'دليل الحسابات', icon: BookOpen, permission: 'accounts.read' },  // i18n-key: rendered through t()
    { to: '/journal', label: 'القيود اليومية', icon: FileText, permission: 'entries.read' },  // i18n-key: rendered through t()
    { to: '/reports', label: 'التقارير المالية', icon: BarChart3, permission: 'reports.sales' },  // i18n-key: rendered through t()
    { to: '/analytics', label: 'تحليل البيانات', icon: TrendingUp, permission: 'reports.sales' },  // i18n-key: rendered through t()
    { to: '/activity', label: 'سجل النشاط', icon: History, permission: 'audit.read' },  // i18n-key: rendered through t()
    { to: '/status', label: 'حالة النظام', icon: Activity, permission: '' },  // i18n-key: rendered through t()
];

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
    const { t } = useI18n();
    const { can } = useAuth();

    return (
        <>
            {open && (
                <button className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" onClick={onClose} />
            )}
            <aside
                className={`fixed right-0 top-0 z-40 h-screen w-64 border-l border-slate-800 bg-slate-900 text-white transition-transform lg:translate-x-0 ${
                    open ? 'translate-x-0' : 'translate-x-full'
                }`}
            >
                <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
                    <div>
                        <div className="font-bold">ERP</div>
                        <div className="text-xs text-slate-400">مبيعات ومحاسبة وتقارير</div>  // i18n-key: rendered through t()
                    </div>
                    <button className="lg:hidden" onClick={onClose}>
                        <X />
                    </button>
                </div>

                <nav className="space-y-1 overflow-y-auto p-3 pb-16">
                    {menu
                        .filter((item) => item.permission === '' || can(item.permission))
                        .map((item) => {
                            const Icon = item.icon;
                            return (
                                <NavLink
                                    key={item.to}
                                    to={item.to}
                                    end={item.to === '/'}
                                    onClick={onClose}
                                    className={({ isActive }) =>
                                        `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                                            isActive
                                                ? 'bg-blue-600 text-white'
                                                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                                        }`
                                    }
                                >
                                    <Icon className="h-5 w-5" />
                                    {t(item.label)}
                                </NavLink>
                            );
                        })}
                </nav>
                <div className="border-t border-slate-800 px-4 py-3">
                    <LanguageSwitch className="w-full rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800" />
                </div>
            </aside>
        </>
    );
}
