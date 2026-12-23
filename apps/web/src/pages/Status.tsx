import { useEffect, useState } from 'react';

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

    if (error) return <div className="p-8 text-red-600">تعذر تحميل الحالة: {error}</div>;
    if (!data) return <div className="p-8 text-slate-500">جارٍ القياس…</div>;

    const { ci, live } = data;
    const ok = live.status === 'ok';

    const rows: Row[] = [
        {
            title: '١. الاختبارات',
            value: ci.generated ? `${ci.tests.total} اختبار — ناجح ${ci.tests.passed}، فاشل ${ci.tests.failed}` : null,
            detail: ci.generated ? `وحدة ${ci.tests.unit} · تكامل ${ci.tests.integration} · شامل ${ci.tests.e2e} — الأمر: npx jest --coverage و node tests/api.e2e.mjs` : undefined,
            link: ci.evidence.tests,
            pending: 'لا توجد أرقام من خط الإنتاج بعد.',
        },
        {
            title: '٢. التغطية',
            value: ci.generated ? `${pct(ci.coverage.statements)} تعليمات · ${pct(ci.coverage.lines)} أسطر · ${pct(ci.coverage.branches)} فروع` : null,
            link: ci.evidence.coverage,
            pending: 'لا توجد تغطية مقاسة بعد.',
        },
        {
            title: '٣. التكامل المستمر وآخر تشغيل',
            value: ci.generated ? `أرقام الالتزام ${ci.commit.slice(0, 7)} على ${ci.branch}` : null,
            detail: [
                ci.generated && ci.generatedAt ? new Date(ci.generatedAt).toLocaleString('ar-EG') : null,
                live.buildCommit ? `النسخة المنشورة الآن ${live.buildCommit.slice(0, 7)}` : null,
                live.buildCommit && ci.generated && live.buildCommit.slice(0, 7) !== ci.commit.slice(0, 7)
                    ? 'الأرقام أقدم من النسخة المنشورة ببناء واحد: تُكتب في نهاية التشغيل ثم تُنشر بعده.'
                    : 'الأرقام والنسخة المنشورة من نفس الالتزام.',
            ]
                .filter(Boolean)
                .join(' · '),
            link: ci.evidence.ci,
            pending: 'لم يُسجَّل تشغيل بعد.',
        },
        {
            title: '٤. بيئة المراجعة',
            value: ci.staging?.url ? 'منشورة' : null,
            detail: ci.staging?.healthUrl ? `فحص الصحة: ${ci.staging.healthUrl}` : undefined,
            link: ci.staging?.url || null,
            pending: 'لم تُنشأ بعد؛ الرابط يظهر هنا بمجرد نشرها.',
        },
        {
            title: '٥. الأمان وسجل التدقيق',
            value: ci.security?.proven ? `${ci.security.tests} اختبارات تثبت الرفض وصف التدقيق` : null,
            detail: ci.security?.proven
                ? `صلاحيات لكل مسار · سجل تدقيق يكتب من فعل ماذا وعلى أي سجل ومتى ومن أي عنوان وبرقم الطلب · أخطاء آخر 24 ساعة: ${live.errors24h ?? '—'}`
                : 'الصلاحيات والحدود والترويسات موجودة، لكن لا يوجد بعد اختبار يثبت رفض سجل شركة أخرى وكتابة صف تدقيق كامل.',
            link: ci.evidence.security,
            pending: 'ينتظر تشغيل اختبارات الأمان في خط الإنتاج.',
        },
        {
            title: '٦. الأداء المقاس',
            value: ci.load?.p95Ms ? `p95 ${ci.load.p95Ms} ms على ${ci.load.requests} طلب · تزامن ${ci.load.concurrency ?? 0} · أخطاء ${ci.load.errors}` : null,
            detail: latency !== null ? `قياس مباشر الآن: ${latency} ms · قاعدة البيانات ${live.db.ms} ms` : undefined,
            link: ci.evidence.performance,
            pending: 'لم يُشغَّل اختبار الحمل بعد.',
        },
        {
            title: '٧. المراقبة والنسخ الاحتياطي',
            value: ci.drill ? `استعادة مختبَرة: ${ci.drill.tablesMatched}/${ci.drill.tablesCompared} جدول متطابق · ${bytes(ci.drill.dumpBytes)}` : null,
            detail: `فحص الصحة: قاعدة البيانات ${live.db.ok ? 'سليمة' : 'متوقفة'} · الكاش ${live.cache.ok ? 'يعمل' : 'متوقف'}`,
            link: ci.evidence.monitoring,
            pending: 'لم يُشغَّل اختبار الاستعادة بعد.',
        },
        {
            title: '٨. التوثيق',
            value: 'معمارية · قرارات تقنية · دليل تشغيل · مرجع API',
            detail: 'مرجع الواجهات متاح على /docs',
            link: ci.evidence.docs,
        },
        {
            title: '٩. البيانات التجريبية والحالات الصعبة',
            value: 'شركة فارغة · صنف بدون رصيد · صنف بأقل من التكلفة · فاتورة متأخرة · مسودة · ملغاة · دفعة مرفوضة',
            detail: 'تُبنى من سكربت ثابت عند أول تشغيل',
            link: ci.evidence.seed,
        },
    ];

    return (
        <div className="mx-auto max-w-5xl p-6" dir="rtl">
            <div className="mb-4 flex items-center justify-between">
                <h1 className="text-2xl font-bold text-slate-800">حالة النظام</h1>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                    {ok ? 'يعمل الآن' : 'تدهور في الخدمة'}
                </span>
            </div>
            <p className="mb-6 text-sm text-slate-500">
                كل رقم هنا أنتجه خط الإنتاج نفسه، ولكل بند رابط يثبته. البند غير المكتمل يظهر «قيد الانتظار» مع السبب، ولا يظهر برقم لا سند له.
            </p>

            <div className="grid gap-4 md:grid-cols-2">
                {rows.map((row) => (
                    <section key={row.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                        <h2 className="mb-2 text-base font-semibold text-slate-800">{row.title}</h2>
                        {row.value ? (
                            <p className="text-sm font-medium text-slate-700">{row.value}</p>
                        ) : (
                            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">قيد الانتظار — {row.pending || 'لا يوجد دليل بعد'}</p>
                        )}
                        {row.detail && <p className="mt-1 text-xs text-slate-500">{row.detail}</p>}
                        {row.link && (
                            <a className="mt-2 inline-block text-sm text-indigo-600 underline" href={row.link} target="_blank" rel="noreferrer">
                                الدليل
                            </a>
                        )}
                    </section>
                ))}
            </div>

            <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-2 text-base font-semibold text-slate-800">فحص الصحة الآن</h2>
                <p className="text-sm text-slate-600">
                    قاعدة البيانات {live.db.ok ? 'سليمة' : 'لا تستجيب'} ({live.db.ms} ms) · الكاش {live.cache.ok ? 'يعمل' : 'متوقف'} · مدة التشغيل {live.uptimeSeconds} ثانية · Node {live.node}
                </p>
                <p className="mt-1 text-xs text-slate-400">قياس {new Date(live.checkedAt).toLocaleString('ar-EG')}</p>
            </section>

            {ci.whatsNew?.length > 0 && (
                <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-2 text-base font-semibold text-slate-800">ما الجديد في هذه النسخة</h2>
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
