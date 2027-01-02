import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';

type Evidence = { tests?: string | null; coverage?: string | null; ci?: string | null; security?: string | null; performance?: string | null; monitoring?: string | null; docs?: string | null; seed?: string | null };

type Status = {
    ci: {
        generated: boolean;
        generatedAt: string | null;
        commit: string;
        branch: string;
        runUrl: string | null;
        tests: { total: number; passed: number; failed: number; unit: number; integration: number; e2e: number };
        coverage: { statements: number; branches: number; functions: number; lines: number };
        load: { p95Ms: number | null; requests: number; concurrency?: number; errors: number };
        drill: { ok: boolean; dumpBytes: number; tablesCompared: number; tablesMatched: number } | null;
        staging: { url: string | null; healthUrl: string | null; checkedAt: string | null };
        security?: { proven: boolean; tests: number; titles: string[] };
        evidence: Evidence;
        whatsNew: string[];
    };
    live: { status: string; db: { ok: boolean; ms: number }; cache: { ok: boolean }; errors24h: number | null; checkedAt: string; uptimeSeconds: number; node: string; buildCommit?: string; buildBranch?: string };
};

const pct = (n: number) => `${Math.round(n * 10) / 10}%`;
const bytes = (n: number) => (n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

type Row = { title: string; value: string | null; detail?: string; link?: string | null; pending?: string };

/** Public page: nine sections, one per requirement, each with its real value and its evidence link. */
export default function Status() {
    const { t } = useI18n();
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
                    /* a failed sample is simply not counted */
                }
            }
            if (samples.length) setLatency(Math.round(samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]));
        };
        measure();
    }, []);

    if (error) return <div className="p-8 text-red-600">{t('تعذر تحميل الحالة:')} {error}</div>;
    if (!data) return <div className="p-8 text-slate-500">{t('جارٍ القياس…')}</div>;

    const { ci, live } = data;
    const ok = live.status === 'ok';

    const rows: Row[] = [
        {
            title: t('١. الاختبارات'),
            value: ci.generated ? `${ci.tests.total} ${t('اختبار — ناجح')} ${ci.tests.passed}, ${t('فاشل')} ${ci.tests.failed}` : null,
            detail: ci.generated ? `${t('وحدة')} ${ci.tests.unit} · ${t('تكامل')} ${ci.tests.integration} · ${t('شامل')} ${ci.tests.e2e} — ${t('الأمر: npx jest --coverage و node tests/api.e2e.mjs')}` : undefined,
            link: ci.evidence.tests,
            pending: t('لا توجد أرقام من خط الإنتاج بعد.'),
        },
        {
            title: t('٢. التغطية'),
            value: ci.generated ? `${pct(ci.coverage.statements)} ${t('تعليمات')} · ${pct(ci.coverage.lines)} ${t('أسطر')} · ${pct(ci.coverage.branches)} ${t('فروع')}` : null,
            link: ci.evidence.coverage,
            pending: t('لا توجد تغطية مقاسة بعد.'),
        },
        {
            title: t('٣. التكامل المستمر وآخر تشغيل'),
            value: ci.generated ? `${t('أرقام الالتزام')} ${ci.commit.slice(0, 7)} ${t('على')} ${ci.branch}` : null,
            detail: [
                ci.generated && ci.generatedAt ? new Date(ci.generatedAt).toLocaleString('ar-EG') : null,
                live.buildCommit ? `${t('النسخة المنشورة الآن')} ${live.buildCommit.slice(0, 7)}` : null,
                live.buildCommit && ci.generated && live.buildCommit.slice(0, 7) !== ci.commit.slice(0, 7)
                    ? t('الأرقام أقدم من النسخة المنشورة ببناء واحد: تُكتب في نهاية التشغيل ثم تُنشر بعده.')
                    : t('الأرقام والنسخة المنشورة من نفس الالتزام.'),
            ]
                .filter(Boolean)
                .join(' · '),
            link: ci.evidence.ci,
            pending: t('لم يُسجَّل تشغيل بعد.'),
        },
        {
            title: t('٤. بيئة المراجعة'),
            value: ci.staging?.url ? t('منشورة') : null,
            detail: ci.staging?.healthUrl ? `${t('فحص الصحة:')} ${ci.staging.healthUrl}` : undefined,
            link: ci.staging?.url || null,
            pending: t('لم تُنشأ بعد؛ الرابط يظهر هنا بمجرد نشرها.'),
        },
        {
            title: t('٥. الأمان وسجل التدقيق'),
            value: ci.security?.proven ? `${ci.security.tests} ${t('اختبارات تثبت الرفض وصف التدقيق')}` : null,
            detail: ci.security?.proven
                ? `${t('صلاحيات لكل مسار · سجل تدقيق يكتب من فعل ماذا وعلى أي سجل ومتى ومن أي عنوان وبرقم الطلب · أخطاء آخر 24 ساعة:')} ${live.errors24h ?? '—'}`
                : t('الصلاحيات والحدود والترويسات موجودة، لكن لا يوجد بعد اختبار يثبت رفض سجل شركة أخرى وكتابة صف تدقيق كامل.'),
            link: ci.evidence.security,
            pending: t('ينتظر تشغيل اختبارات الأمان في خط الإنتاج.'),
        },
        {
            title: t('٦. الأداء المقاس'),
            value: ci.load?.p95Ms ? `p95 ${ci.load.p95Ms} ms ${t('على')} ${ci.load.requests} ${t('طلب')} · ${t('تزامن')} ${ci.load.concurrency ?? 0} · ${t('أخطاء')} ${ci.load.errors}` : null,
            detail: latency !== null ? `${t('قياس مباشر الآن:')} ${latency} ms · ${t('قاعدة البيانات')} ${live.db.ms} ms` : undefined,
            link: ci.evidence.performance,
            pending: t('لم يُشغَّل اختبار الحمل بعد.'),
        },
        {
            title: t('٧. المراقبة والنسخ الاحتياطي'),
            value: ci.drill ? `${t('استعادة مختبَرة:')} ${ci.drill.tablesMatched}/${ci.drill.tablesCompared} ${t('جدول متطابق')} · ${bytes(ci.drill.dumpBytes)}` : null,
            detail: `${t('فحص الصحة: قاعدة البيانات')} ${live.db.ok ? t('سليمة') : t('متوقفة')} · ${t('الكاش')} ${live.cache.ok ? t('يعمل') : t('متوقف')}`,
            link: ci.evidence.monitoring,
            pending: t('لم يُشغَّل اختبار الاستعادة بعد.'),
        },
        {
            title: t('٨. التوثيق'),
            value: t('معمارية · قرارات تقنية · دليل تشغيل · مرجع API'),
            detail: t('مرجع الواجهات متاح على /docs'),
            link: ci.evidence.docs,
        },
        {
            title: t('٩. البيانات التجريبية والحالات الصعبة'),
            value: t('شركة فارغة · صنف بدون رصيد · صنف بأقل من التكلفة · فاتورة متأخرة · مسودة · ملغاة · دفعة مرفوضة'),
            detail: t('تُبنى من سكربت ثابت عند أول تشغيل'),
            link: ci.evidence.seed,
        },
    ];
    // A green badge above a pending row is the lie the standard exists to prevent, so the badge
    // counts the rows that have no value yet instead of trusting the health answer alone.
    const pendingCount = rows.filter((row) => !row.value).length;

    return (
        <div className="mx-auto max-w-5xl p-6" dir="rtl">
            <div className="mb-4 flex items-center justify-between">
                <h1 className="text-2xl font-bold text-slate-800">{t('حالة النظام')}</h1>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${!ok ? 'bg-red-100 text-red-700' : pendingCount ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
                    {!ok ? t('تدهور في الخدمة') : pendingCount ? `${pendingCount} ${t('من ٩ قيد الانتظار')}` : t('التسعة مكتملة')}
                </span>
            </div>
            <p className="mb-6 text-sm text-slate-500">
                {t('كل رقم هنا أنتجه خط الإنتاج نفسه، ولكل بند رابط يثبته. البند غير المكتمل يظهر «قيد الانتظار» مع السبب')}{t('، ولا يظهر برقم لا سند له.')}
            </p>

            <div className="grid gap-4 md:grid-cols-2">
                {rows.map((row) => (
                    <section key={row.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                        <h2 className="mb-2 text-base font-semibold text-slate-800">{row.title}</h2>
                        {row.value ? (
                            <p className="text-sm font-medium text-slate-700">{row.value}</p>
                        ) : (
                            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{t('قيد الانتظار —')} {row.pending || t('لا يوجد دليل بعد')}</p>
                        )}
                        {row.detail && <p className="mt-1 text-xs text-slate-500">{row.detail}</p>}
                        {row.link && (
                            <a className="mt-2 inline-block text-sm text-indigo-600 underline" href={row.link} target="_blank" rel="noreferrer">
                                {t('الدليل')}
                            </a>
                        )}
                    </section>
                ))}
            </div>

            <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-2 text-base font-semibold text-slate-800">{t('فحص الصحة الآن')}</h2>
                <p className="text-sm text-slate-600">
                    {t('قاعدة البيانات')} {live.db.ok ? t('سليمة') : t('لا تستجيب')} ({live.db.ms} ms) · {t('الكاش')} {live.cache.ok ? t('يعمل') : t('متوقف')} · {t('مدة التشغيل')} {live.uptimeSeconds} {t('ثانية')} · Node {live.node}
                </p>
                <p className="mt-1 text-xs text-slate-400">{t('قياس')} {new Date(live.checkedAt).toLocaleString(t('ar-EG'))}</p>
            </section>

            {ci.whatsNew?.length > 0 && (
                <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-2 text-base font-semibold text-slate-800">{t('ما الجديد في هذه النسخة')}</h2>
                    <ul className="list-disc space-y-1 pr-5 text-sm text-slate-700">
                        {ci.whatsNew.map((w, i) => (
                            <li key={i}>{w}</li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}
