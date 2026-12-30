import {
    createContext,
    ReactNode,
    useContext,

    useEffect,
    useState,
} from 'react';
import { api } from './api';

export interface AuthUser {
    id: string;

    email: string;
    fullName: string;
    companyId: string;
    companyName: string;

    isSuperAdmin: boolean;
    roleName: string;
    permissions: string[];
}

interface AuthContextValue {
    user: AuthUser | null;
    loading: boolean;
    login: (email: string, password: string) => Promise<void>;

    logout: () => void;
    can: (permission: string) => boolean;
    refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<AuthUser | null>(() => {
        const raw = localStorage.getItem('erp_user');

        return raw ? JSON.parse(raw) : null;
    });
    const [loading, setLoading] = useState(true);

    const saveUser = (value: AuthUser | null) => {

        setUser(value);
        if (value) {

         localStorage.setItem('erp_user', JSON.stringify(value));
         localStorage.setItem('erp_company_id', value.companyId);
     } else {
         localStorage.removeItem('erp_user');

         localStorage.removeItem('erp_company_id');
     }
};

const refresh = async () => {
     if (!localStorage.getItem('erp_token')) {
         setLoading(false);
         return;

     }
     try {
         const current = await api.get('/auth/me');
         saveUser(current);
     } catch {
         saveUser(null);
     } finally {

         setLoading(false);
     }
};

useEffect(() => {
     refresh();
}, []);

const login = async (email: string, password: string) => {
     const result = await api.post('/auth/login', { email, password });
     localStorage.setItem('erp_token', result.accessToken);
     saveUser(result.user);

};

const logout = () => {
     localStorage.removeItem('erp_token');
     localStorage.removeItem('erp_demo_expires');
     saveUser(null);
     location.href = '/login';
};

const can = (permission: string) =>
     Boolean(user?.isSuperAdmin || user?.permissions?.includes(permission));

return (

         <AuthContext.Provider
             value={{ user, loading, login, logout, can, refresh }}
         >
             {children}

         </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);
