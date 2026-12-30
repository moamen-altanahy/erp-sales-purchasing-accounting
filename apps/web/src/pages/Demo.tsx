import { useState } from 'react';
import { useI18n } from '../lib/i18n';

type Result = { label: string; status: number | string; body: any } | null;

const call = async (label: string, path: string, init?: RequestInit): Promise<Result> => {
    try {
        const res = await fetch(path, init);
        let body: any = null;
        try {
            body = await res.json();
        } catch {
            body = null;
        }
        return { label, status: res.status, body };
    } catch (e: any) {
        return { label, status: 'network error', body: { message: e.message } };
    }
};

/** Guided demo: every button here calls the real API, with the real permissions and limits. */
export default function Demo() {
    const { t } = useI18n();
    const [refusal, setRefusal] = useState<Result>(null);
    const [limit, setLimit] = useState<Result>(null);
    const [invalid, setInvalid] = useState<Result>(null);
    const [audit, setAudit] = useState<any[]>([]);
    const [busy, setBusy] = useState('');

    const tryRefusal = async () => {
        setBusy('refusal');
        const login = await call('login', '/api/auth/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'demo.viewer@erp.local', password: 'Admin@123' }),
        });
        const token = login?.body?.data?.accessToken;
        const users = await call('list users as the read-only account', '/api/users', { headers: { authorization: `Bearer ${token}` } });
        setRefusal({ label: t('محاولة قراءة المستخدمين بحساب للقراءة فقط'), status: users!.status, body: users!.body });
        setBusy('');
    };

    const tryLimit = async () => {
        setBusy('limit');
        const statuses: number[] = [];
        for (let i = 0; i < 8; i++) {
            const res = await fetch('/api/demo/ping', { method: 'POST' });
            statuses.push(res.status);
            if (res.status === 429) break;
        }
        setLimit({ label: t('ثماني محاولات على مسار محدود بخمس في الدقيقة'), status: statuses.join(' → '), body: { message: statuses.includes(429) ? t('الحد ردّ فعلاً بـ 429') : t('لم يُبلغ الحد بعد') } });
        setBusy('');
    };

    const tryInvalid = async () => {
        setBusy('invalid');
        const res = await call('invalid login body', '/api/auth/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'not-an-email', password: 'x' }),
        });
        setInvalid(res);
        setBusy('');
    };

    const writeAuditRow = async () => {
        setBusy('audit');
        await call('note', '/api/demo/note', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: t('زيارة من صفحة التجربة') }) });
        const res = await fetch('/api/demo/audit');
        const json = await res.json();
        setAudit(json.data ?? json);
        setBusy('');
    };

    return (
        <div className="mx-auto max-w-4xl p-6" dir="rtl">
            <div className="mb-2 flex items-center gap-3">
                <h1 className="text-2xl font-bold text-slate-800">{t('تجربة موجّهة')}</h1>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">{t('بيئة تجربة — ليست بياناتك')}</span>
            </div>
            <p className="mb-6 text-sm text-slate-600">
                {t('كل زر هنا ينادي الواجهة الحقيقية بنفس الصلاحيات والحدود المستخدمة في النظام. لا يكتب شيئًا من بيانات العمل،')}
                {t('وأقصى ما يفعله هو صف في سجل التدقيق.')}
            </p>

            <Block title={t('١. محاولة عمل لا تسمح به الصلاحية')} action={t('جرّب الرفض')} onClick={tryRefusal} busy={busy === 'refusal'} result={refusal}
                hint={t('يسجّل الدخول بحساب للقراءة فقط ثم يطلب قائمة المستخدمين.')} />
            <Block title={t('٢. تجاوز حد الطلبات')} action={t('جرّب الحد')} onClick={tryLimit} busy={busy === 'limit'} result={limit}
                hint={t('مسار /api/demo/ping محدود بخمسة طلبات في الدقيقة، فيرد 429.')} />
            <Block title={t('٣. بيانات غير صحيحة')} action={t('أرسل بيانات خاطئة')} onClick={tryInvalid} busy={busy === 'invalid'} result={invalid}
                hint={t('بريد غير صالح وكلمة مرور قصيرة: التحقق يرد 400 مع الرسائل.')} />

            <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-2 text-base font-semibold text-slate-800">{t('٤. سجل التدقيق')}</h2>
                <p className="mb-3 text-xs text-slate-500">{t('اكتب صفًا ثم شاهده يظهر في السجل نفسه الذي يقرأه مدير النظام.')}</p>
                <button onClick={writeAuditRow} disabled={busy === 'audit'} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                    {busy === 'audit' ? t('جارٍ الكتابة…') : t('اكتب صفًا في السجل')}
                </button>
                {audit.length > 0 && (
                    <table className="mt-4 w-full text-right text-xs text-slate-600">
                        <thead>
                            <tr className="border-b text-slate-400">
                                <th className="py-1">{t('النوع')}</th>
                                <th>{t('الإجراء')}</th>
                                <th>{t('ملاحظة')}</th>
                                <th>{t('الوقت')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {audit.map((r) => (
                                <tr key={r.id} className="border-b last:border-0">
                                    <td className="py-1">{r.entityType}</td>
                                    <td>{r.action}</td>
                                    <td>{r.note}</td>
                                    <td>{new Date(r.createdAt).toLocaleTimeString('ar-EG')}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-2 text-base font-semibold text-slate-800">{t('٥. النسخ الاحتياطي والتوثيق')}</h2>
                <p className="text-sm text-slate-600">
                    {t('نتيجة اختبار الاستعادة الحقيقي وأرقام الاختبارات والتغطية على')} <a className="text-indigo-600 underline" href="/status">{t('صفحة الحالة')}</a>
                    {t('ومرجع الواجهات على')} <a className="text-indigo-600 underline" href="/docs">/docs</a>.
                </p>
            </section>
        </div>
    );
}

function Block({ title, action, onClick, busy, result, hint }: { title: string; action: string; onClick: () => void; busy: boolean; result: Result; hint: string }) {
    const { t } = useI18n();
    return (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-base font-semibold text-slate-800">{title}</h2>
            <p className="mb-3 text-xs text-slate-500">{hint}</p>
            <button onClick={onClick} disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                {busy ? t('جارٍ…') : action}
            </button>
            {result && (
                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
                    <div className="mb-1 font-medium text-slate-700">{t('النتيجة:')} {String(result.status)}</div>
                    <pre className="overflow-x-auto whitespace-pre-wrap text-slate-600" dir="ltr">
                        {JSON.stringify(result.body, null, 2).slice(0, 600)}
                    </pre>
                </div>
            )}
        </section>
    );
}
