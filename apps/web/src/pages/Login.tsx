import { FormEvent, useState } from 'react';
import { LanguageSwitch, useI18n } from '../lib/i18n';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { startDemoSession } from '../components/DemoBanner';

export default function Login() {
    const { user, login } = useAuth();
    const { t } = useI18n();
    const [email, setEmail] = useState('demo.viewer@erp.local');

    const [password, setPassword] = useState('ReadOnly-2026-Viewer');
    const [loading, setLoading] = useState(false);
    const [starting, setStarting] = useState(false);

    /** One click: the API builds a visitor their own seeded company and signs them in. */
    const tryDemo = async () => {
        setStarting(true);
        try {
            const session = await api.post('/demo/session');
            startDemoSession(session);
            location.href = '/';
        } catch (error: any) {
            toast.error(error.message);
            setStarting(false);
        }
    };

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

         <div className="relative flex min-h-screen items-center justify-center bg-slate-950 p-4">
             <div className="absolute right-4 top-4">
                 <LanguageSwitch className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800" />
             </div>
             <form
                 onSubmit={submit}
                 className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl"
             >
                 <h1 className="text-center text-2xl font-bold">{t('نظام الشركة')}</h1>

                 <p className="mb-7 mt-2 text-center text-sm text-slate-500">
                    {t('المبيعات والمحاسبة والتقارير')}
                 </p>

                 <label className="label">{t('البريد الإلكتروني')}</label>

                 <input
                    className="input mb-4"

                     type="email"
                     value={email}
                     onChange={(event) => setEmail(event.target.value)}
                     required

                />

                <label className="label">{t('كلمة المرور')}</label>
                <input

                     className="input mb-6"
                     type="password"
                     value={password}
                     onChange={(event) => setPassword(event.target.value)}

                     required
                />

                <button className="btn-primary w-full" disabled={loading}>

                     {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                     {t('تسجيل الدخول')}
                </button>

                <button
                    type="button"
                    onClick={tryDemo}
                    disabled={starting}
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                >
                    {starting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {t('جرّب النظام الآن، بدون تسجيل')}
                </button>

                <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                     {t('حساب تجريبي للقراءة فقط: demo.viewer@erp.local')}
                     <br />

                     {t('كلمة المرور: ReadOnly-2026-Viewer')}
                     <br />
                     {t('بيانات تجريبية بالكامل: هذا الحساب يقرأ فقط ولا يضيف أو يعدّل أو يعتمد أي شيء.')}
                </div>
            </form>
         </div>

    );
}
