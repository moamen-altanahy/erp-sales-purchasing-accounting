import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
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

    const { can } = useAuth();
    if (!can(permission)) return null;
    return <>{children}</>;
}
