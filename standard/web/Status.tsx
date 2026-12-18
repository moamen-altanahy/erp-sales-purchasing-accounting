import { useEffect, useState } from 'react';

type Status = {
    ci: {
        generated: boolean;
        generatedAt: string | null;
        commit: string;
        branch: string;
        runUrl: string | null;
        tests: { total: number; passed: number; failed: number; unit: number; integration: number; e2e: number };
        coverage: { statements: number; branches: number; functions: number; lines: number };
        load: { p95Ms: number | null; requests: number; errors: number };
        whatsNew: string[];
    };
    live: { status: string; db: { ok: boolean; ms: number }; cache: { ok: boolean }; errors24h: number | null; checkedAt: string; uptimeSeconds: number; node: string };
};

const pct = (n: number) => `${Math.round(n * 10) / 10}%`;

/** Public page: the same numbers the pipeline produced, measured again where it matters. */
export default function Status() {
    const [data, setData] = useState<Status | null>(null);
    const [latency, setLatency] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetch('/api/status')
            .then((r) => r.json())
            .then((j) => setData(j.data ?? j))
            .catch((e) => setError(e.message));

        const measure = async () => {
            const samples: number[] = [];
            for (let i = 0; i < 3; i++) {
                const t = performance.now();
                try {
                    await fetch('/api/health', { cache: 'no-store' });
                    samples.push(performance.now() - t);
                } catch {
                    /* ignore a failed sample */
                }
            }
            if (samples.length) setLatency(Math.round(samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]));
        };
        measure();
    }, []);

    if (error) return <div className="p-8 text-red-600">تعذر تحميل الحالة: {error}</div>;
    if (!data) return <div className="p-8 text-slate-500">جارٍ القياس…</div>;

    const { ci, live } = data;
    const ok = live.status === 'ok';

    return (
        <div className="mx-auto max-w-5xl p-6" dir="rtl">
            <div className="mb-6 flex items-center justify-between">
                <h1 className="text-2xl font-bold text-slate-800">حالة النظام</h1>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                    {ok ? 'يعمل الآن' : 'تدهور في الخدمة'}
                </span>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
                <Card title="فحص الصحة">
                    <Row label="قاعدة البيانات" value={live.db.ok ? `سليمة · ${live.db.ms} ms` : 'لا تستجيب'} good={live.db.ok} />
                    <Row label="الكاش" value={live.cache.ok ? 'يعمل' : 'متوقف'} good={live.cache.ok} />
                    <Row label="زمن الاستجابة الآن" value={latency !== null ? `${latency} ms` : '—'} good={latency !== null && latency < 1000} />
                    <Row label="مدة التشغيل" value={`${live.uptimeSeconds} ثانية`} good />
                    <p className="mt-2 text-xs text-slate-400">تم القياس {new Date(live.checkedAt).toLocaleString('ar-EG')} على Node {live.node}</p>
                </Card>

                <Card title="الاختبارات">
                    {ci.generated ? (
                        <>
                            <Row label="إجمالي الاختبارات" value={`${ci.tests.total} (ناجح ${ci.tests.passed} · فاشل ${ci.tests.failed})`} good={ci.tests.failed === 0} />
                            <Row label="وحدة · تكامل · شامل" value={`${ci.tests.unit} · ${ci.tests.integration} · ${ci.tests.e2e}`} good />
                            <Row label="تغطية الأسطر" value={pct(ci.coverage.lines)} good={ci.coverage.lines > 0} />
                            <Row label="تغطية الفروع" value={pct(ci.coverage.branches)} good={ci.coverage.branches > 0} />
                        </>
                    ) : (
                        <p className="text-sm text-slate-500">لا توجد أرقام من خط الإنتاج بعد؛ تُكتب هذه الخانة تلقائيًا من آخر تشغيل للاختبارات.</p>
                    )}
                </Card>

                <Card title="آخر تشغيل للبناء">
                    {ci.generated ? (
                        <>
                            <Row label="الالتزام" value={ci.commit.slice(0, 7)} good />
                            <Row label="الفرع" value={ci.branch} good />
                            <Row label="الوقت" value={ci.generatedAt ? new Date(ci.generatedAt).toLocaleString('ar-EG') : '—'} good />
                            {ci.runUrl && (
                                <a className="mt-2 inline-block text-sm text-indigo-600 underline" href={ci.runUrl} target="_blank" rel="noreferrer">
                                    تفاصيل التشغيل على GitHub
                                </a>
                            )}
                        </>
                    ) : (
                        <p className="text-sm text-slate-500">لم يُسجَّل تشغيل بعد.</p>
                    )}
                </Card>

                <Card title="الأداء والأخطاء">
                    <Row label="p95 تحت الحمل" value={ci.load.p95Ms ? `${ci.load.p95Ms} ms · ${ci.load.requests} طلب` : '—'} good={!!ci.load.p95Ms && ci.load.p95Ms < 500} />
                    <Row label="أخطاء آخر 24 ساعة" value={live.errors24h === null ? '—' : String(live.errors24h)} good={live.errors24h === 0} />
                </Card>
            </div>

            {ci.whatsNew?.length > 0 && (
                <Card title="ما الجديد في هذه النسخة">
                    <ul className="list-disc space-y-1 pr-5 text-sm text-slate-700">
                        {ci.whatsNew.map((w, i) => (
                            <li key={i}>{w}</li>
                        ))}
                    </ul>
                </Card>
            )}
        </div>
    );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-lg font-semibold text-slate-800">{title}</h2>
            {children}
        </section>
    );
}

function Row({ label, value, good }: { label: string; value: string; good: boolean }) {
    return (
        <div className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm last:border-0">
            <span className="text-slate-500">{label}</span>
            <span className={good ? 'font-medium text-slate-800' : 'font-medium text-red-600'}>{value}</span>
        </div>
    );
}
