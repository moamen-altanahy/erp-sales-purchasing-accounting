import { FormEvent, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '../lib/auth';

export default function Login() {
    const { user, login } = useAuth();
    const [email, setEmail] = useState('demo.viewer@erp.local');

    const [password, setPassword] = useState('ReadOnly-2026-Viewer');
    const [loading, setLoading] = useState(false);

    if (user) return <Navigate to="/" replace />;

    const submit = async (event: FormEvent) => {

         event.preventDefault();
         setLoading(true);
         try {
             await login(email, password);

             location.href = '/';
         } catch (error: any) {
             toast.error(error.message);
         } finally {
             setLoading(false);

         }
    };

    return (

         <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
             <form
                 onSubmit={submit}
                 className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl"
             >
                 <h1 className="text-center text-2xl font-bold">نظام الشركة</h1>

                 <p className="mb-7 mt-2 text-center text-sm text-slate-500">
                    المبيعات والمحاسبة والتقارير
                 </p>

                 <label className="label">البريد الإلكتروني</label>

                 <input
                    className="input mb-4"

                     type="email"
                     value={email}
                     onChange={(event) => setEmail(event.target.value)}
                     required

                />

                <label className="label">كلمة المرور</label>
                <input

                     className="input mb-6"
                     type="password"
                     value={password}
                     onChange={(event) => setPassword(event.target.value)}

                     required
                />

                <button className="btn-primary w-full" disabled={loading}>

                     {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                     تسجيل الدخول
                </button>

                <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                     حساب تجريبي للقراءة فقط: demo.viewer@erp.local
                     <br />

                     كلمة المرور: ReadOnly-2026-Viewer
                     <br />
                     بيانات تجريبية بالكامل: هذا الحساب يقرأ فقط ولا يضيف أو يعدّل أو يعتمد أي شيء.
                </div>
            </form>
         </div>

    );
}
