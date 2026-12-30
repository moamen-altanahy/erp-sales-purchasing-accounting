import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { Loading } from './ui';

export function AuthGuard({ children }: { children: ReactNode }) {
    const { user, loading } = useAuth();
    if (loading) return <Loading />;
    if (!user) return <Navigate to="/login" replace />;
    return <>{children}</>;
}

export function PermissionGuard({
    permission,
    children,

}: {
    permission: string;
    children: ReactNode;
}) {
    const { t } = useI18n();

    const { can } = useAuth();
    if (!can(permission)) {
        // A refusal has to say so. Returning nothing left the page blank, which reads as a broken
        // app rather than as a boundary doing its job - the same reason a loading state exists.
        return (
            <div className="card" role="alert" dir="rtl" lang="ar">
                <h2 className="text-lg font-semibold text-slate-800">{t('لا تملك صلاحية لهذه الصفحة')}</h2>
                <p className="mt-2 text-sm text-slate-600">
                    {t('هذا الحساب لا يحمل صلاحية')} <code className="rounded bg-slate-100 px-1">{permission}</code>.
                    {t('الطلب نفسه مرفوض من الخادم أيضاً بالرمز 403، وليس هنا فقط.')}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                    This account does not hold {permission}. The server refuses the same request with 403;
                    hiding the link is a courtesy, not the boundary.
                </p>
            </div>
        );
    }
    return <>{children}</>;
}
