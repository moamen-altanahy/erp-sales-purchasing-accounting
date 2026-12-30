import { LogOut, Menu } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { LanguageSwitch, useI18n } from '../lib/i18n';
import { DEMO_KEY } from './DemoBanner';

export function Topbar({ onMenu }: { onMenu: () => void }) {
    const { user, logout } = useAuth();
    const { t } = useI18n();
    // A visitor is inside a company, not an account: the address is nobody's business here, and
    // the only marker is the trial chip.
    const inTrial = Boolean(localStorage.getItem(DEMO_KEY));

    return (

         <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-
white px-4 lg:px-7">
            <button className="text-slate-600 lg:hidden" onClick={onMenu}>
                <Menu />

            </button>
            <div className="hidden lg:block">
                <div className="text-sm font-semibold">{user?.companyName}</div>
                <div className="text-xs text-slate-500">{user?.roleName}</div>

            </div>
            <div className="flex items-center gap-3">
                <LanguageSwitch />
                <div className="text-left">
                    <div className="text-sm font-medium">{user?.fullName}</div>

                    {inTrial ? (
                        <div className="text-xs font-medium text-amber-700">{t('وضع التجربة')}</div>
                    ) : (
                        <div className="text-xs text-slate-500">{user?.email}</div>
                    )}
                </div>
                <button
                    title={t("تسجيل الخروج")}
                    className="rounded-lg border p-2 text-slate-600 hover:bg-slate-50"
                    onClick={logout}
                >

                    <LogOut className="h-4 w-4" />
                </button>
            </div>
         </header>

    );
}
