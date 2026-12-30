import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
    Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
    ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { money, number, today } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Loading, PageHeader } from '../components/ui';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

const COLORS = ['#2563eb', '#0ea5e9', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6'];

// A percentage has to be one bidi isolate, or RTL puts the sign on the wrong side of the digits
// (the same trap format.ts documents for money): 39.91% rendered as %39.91 on the live page.
const pct = (value: number | null | undefined, digits = 2): string =>
    value === null || value === undefined || Number.isNaN(Number(value)) ? '-' : `\u2066${Number(value).toFixed(digits)}%\u2069`;

const SEVERITY_CLS: Record<string, string> = {
    high: 'bg-red-100 text-red-700',
    medium: 'bg-amber-100 text-amber-700',
    low: 'bg-slate-100 text-slate-700',
};

/** The severity word is a dictionary key, resolved where the language is known. */
const severityLabel = (t: (key: string) => string, key: string) =>
    t(key === 'high' ? 'عالية' : key === 'medium' ? 'متوسطة' : 'منخفضة'); // i18n-key: dictionary keys, resolved by the caller

/** A failed request says what failed and offers the retry, instead of an empty screen. */
function ErrorBox({ error, onRetry }: { error: any; onRetry: () => void }) {
    const { t } = useI18n();
    return (
        <div className="card border-red-200 bg-red-50">
            <div className="font-medium text-red-800">{t('تعذر تحميل هذا التقرير')}</div>
            <div className="mt-1 text-sm text-red-700">{error?.message || t('خطأ غير متوقع')}</div>
            <button className="btn-secondary mt-3" onClick={onRetry}>
                {t('إعادة المحاولة')}
            </button>
        </div>
    );
}

function Kpi({ label, value, change, hint }: { label: string; value: string; change?: number | null; hint?: string }) {
    const { t } = useI18n();
    const up = typeof change === 'number' && change >= 0;
    return (
        <div className="card">
            <div className="text-sm text-slate-500">{label}</div>
            <div className="mt-2 text-xl font-bold">{value}</div>
            {typeof change === 'number' && (
                <div className={`mt-1 text-xs ${up ? 'text-green-700' : 'text-red-700'}`}>
                    {up ? '▲' : '▼'} {pct(Math.abs(change))} {t('عن الفترة السابقة')}
                </div>
            )}
            {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
        </div>
    );
}

export default function Analytics() {
    const { t } = useI18n();
    const { can } = useAuth();
    const [tab, setTab] = useState('overview');
    const [from, setFrom] = useState(new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10));
    const [to, setTo] = useState(today());
    const [grain, setGrain] = useState('week');
    const [applying, setApplying] = useState(false);
    // A refusal is a decision with a reason, so the reason is typed by the person making it instead
    // of being a constant string the audit log repeats for every refusal.
    const [rejecting, setRejecting] = useState<{ id: string; label: string; reason: string } | null>(null);
    const finance = can('reports.finance');
    // Approving a fix is a write, not a read: a demo account may read the finance screens and still
    // must not be offered these buttons.
    const canApprove = can('reports.approve');

    const params = { from, to };
    const overview = useQuery({ queryKey: ['an-overview', from, to], queryFn: () => api.get('/analytics/overview', { params }), enabled: tab === 'overview' });
    const trends = useQuery({ queryKey: ['an-trends', from, to, grain], queryFn: () => api.get('/analytics/trends', { params: { ...params, grain } }), enabled: tab === 'overview' });
    const quality = useQuery({ queryKey: ['an-quality'], queryFn: () => api.get('/analytics/quality'), enabled: tab === 'quality' });
    const abc = useQuery({ queryKey: ['an-abc', from, to], queryFn: () => api.get('/analytics/abc', { params }), enabled: tab === 'segments' });
    const rfm = useQuery({ queryKey: ['an-rfm', from, to], queryFn: () => api.get('/analytics/rfm', { params }), enabled: tab === 'segments' });
    const margin = useQuery({ queryKey: ['an-margin', from, to], queryFn: () => api.get('/analytics/margin', { params: { ...params, dimension: 'product' } }), enabled: tab === 'segments' });
    const collections = useQuery({ queryKey: ['an-collections'], queryFn: () => api.get('/analytics/collections', { params: { weeks: 8 } }), enabled: tab === 'collections' && finance });
    const purchases = useQuery({ queryKey: ['an-purchases', from, to, grain], queryFn: () => api.get('/analytics/purchases', { params: { from, to, grain } }), enabled: tab === 'supply' });
    const stock = useQuery({ queryKey: ['an-inventory', from, to], queryFn: () => api.get('/analytics/inventory', { params: { from, to } }), enabled: tab === 'supply' });
    const salesForecast = useQuery({ queryKey: ['an-sales-forecast'], queryFn: () => api.get('/analytics/forecast/sales', { params: { horizon: 4 } }), enabled: tab === 'forecast' });
    const demand = useQuery({ queryKey: ['an-demand'], queryFn: () => api.get('/analytics/forecast/demand', { params: { horizon: 4, limit: 4 } }), enabled: tab === 'forecast' });
    const cashflow = useQuery({ queryKey: ['an-cashflow'], queryFn: () => api.get('/analytics/forecast/cashflow', { params: { weeks: 8 } }), enabled: tab === 'forecast' && finance });

    const download = async (report: string, format: 'csv' | 'xls') => {
        try {
            const blob = await api.get(`/analytics/export/${report}`, { params: { ...params, format }, responseType: 'blob' });
            const url = URL.createObjectURL(blob as any);
            const link = document.createElement('a');
            link.href = url;
            link.download = `analytics-${report}.${format}`;
            link.click();
            URL.revokeObjectURL(url);
        } catch (error: any) {
            toast.error(error.message || t('تعذر التصدير'));
        }
    };

    const applyFixes = async (ids: string[]) => {
        if (!ids.length) return;
        setApplying(true);
        try {
            const result = await api.post('/analytics/quality/apply', { proposalIds: ids });
            toast.success(`${result.appliedCount} ${t('إصلاحاً معتمداً')}${result.refusedCount ? `, ${result.refusedCount} ${t('مرفوضاً بسبب')}` : ''}`);
            await quality.refetch();
        } catch (error: any) {
            toast.error(error.message || t('تعذر اعتماد الإصلاح'));
        } finally {
            setApplying(false);
        }
    };

    const startReject = (id: string, label: string) => setRejecting({ id, label, reason: '' });

    const confirmReject = async () => {
        if (!rejecting) return;
        const reason = rejecting.reason.trim();
        if (reason.length < 3) {
            toast.error(t('اكتب سبباً للرفض أولاً: سطر واحد يكفي، ويُسجَّل في سجل النشاط مع اسمك ووقت القرار'));
            return;
        }
        setApplying(true);
        try {
            const result = await api.post('/analytics/quality/reject', { proposalIds: [rejecting.id], reason });
            toast.success(`${t('سُجّل الرفض')} (${result.rejectedCount}) ${t('ولن يُعرض الإصلاح مرة أخرى ما لم تتغير القيمة')}`);
            setRejecting(null);
            await quality.refetch();
        } catch (error: any) {
            toast.error(error.message || t('تعذر تسجيل الرفض'));
        } finally {
            setApplying(false);
        }
    };

    const tabs: [string, string][] = [
        ['overview', t('نظرة عامة')],
        ['quality', t('جودة البيانات')],
        ['segments', t('الأصناف والعملاء')],
        ['supply', t('المشتريات والمخزون')],
        ['collections', t('التحصيل')],
        ['forecast', t('التوقعات')],
    ];

    const o = overview.data;
    const q = quality.data;
    const fixable = (q?.issues || []).filter((i: any) => i.fixable && !i.rejected);

    return (
        <>
            <PageHeader
                title={t('تحليل البيانات')}
                description={t('طبقة قراءة فقط فوق بيانات النظام: مبيعات ومشتريات وربحية ومخزون وتحصيل، بنفس أرقام الفواتير والقيود التي أمامك')}
            />

            <div className="card mb-5 grid gap-4 md:grid-cols-4">
                <div>
                    <label className="label">{t('من')}</label>
                    <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                    <label className="label">{t('إلى')}</label>
                    <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
                <div>
                    <label className="label">{t('تجميع الاتجاه')}</label>
                    <select className="input" value={grain} onChange={(e) => setGrain(e.target.value)}>
                        <option value="day">{t('يوم')}</option>
                        <option value="week">{t('أسبوع')}</option>
                        <option value="month">{t('شهر')}</option>
                    </select>
                </div>
                <div className="flex items-end">
                    <button className="btn-secondary w-full" onClick={() => download('overview', 'xls')}>
                        {t('تصدير الفترة إلى Excel')}
                    </button>
                </div>
            </div>

            <div className="mb-5 flex flex-wrap gap-2">
                {tabs.map(([key, label]) => (
                    <button key={key} className={tab === key ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab(key)}>
                        {label}
                    </button>
                ))}
            </div>

            <div className="card mb-5 border-blue-200 bg-blue-50 text-sm text-blue-900">
                {t('النماذج هنا لا تُنشئ قيداً ولا تغيّر مخزوناً ولا حالة فاتورة. وإصلاحات جودة البيانات لا تلمس أي مستند مرحّل:')}
                {t('ما يمكن اعتماده هو بيانات أساسية فقط، ويُسجَّل كل اعتماد في سجل النشاط بالقيمة قبل وبعد.')}
            </div>

            {tab === 'overview' && (
                <>
                    {overview.isLoading && <Loading />}
                    {overview.isError && <ErrorBox error={overview.error} onRetry={() => overview.refetch()} />}
                    {o && (
                        <>
                            {o.comparable === false && (
                                <div className="card mb-5 border-amber-200 bg-amber-50 text-sm text-amber-900">
                                    {t('لا تُعرض نسب تغير لهذه الفترة:')} {o.comparisonNote}
                                </div>
                            )}
                            <div className="mb-5 grid gap-4 md:grid-cols-4">
                                <Kpi label={t('صافي الإيراد')} value={money(o.totals.revenue)} change={o.change.revenue} hint={t('بعد الخصم والمرتجع، بدون ضريبة')} />
                                <Kpi label={t('الربح الإجمالي')} value={money(o.totals.profit)} change={o.change.profit} />
                                <Kpi label={t('نسبة الهامش')} value={pct(o.totals.marginPct)} change={o.change.marginPct} />
                                <Kpi label={t('عدد الفواتير')} value={number(o.totals.invoiceCount, 0)} change={o.change.invoiceCount} />
                                <Kpi label={t('متوسط الفاتورة')} value={money(o.averages.orderValue)} />
                                <Kpi label={t('المستحق على العملاء')} value={money(o.receivables.open)} hint={`${t('منه متأخر')} ${money(o.receivables.overdue)}`} />
                                <Kpi label={t('قيمة المخزون بالتكلفة')} value={money(o.inventory.stockValue)} hint={`${number(o.inventory.lowStock, 0)} ${t('صنف عند حد الطلب أو تحته')}`} />
                                <Kpi label={t('المحصّل في الفترة')} value={money(o.collections.collected)} />
                            </div>

                            <div className="card mb-5">
                                <div className="mb-3 font-bold">{t('الإيراد والربح')} ({grain === 'day' ? t('يومي') : grain === 'week' ? t('أسبوعي') : t('شهري')})</div>
                                {trends.isLoading ? (
                                    <Loading />
                                ) : trends.isError ? (
                                    <ErrorBox error={trends.error} onRetry={() => trends.refetch()} />
                                ) : (trends.data?.series || []).length === 0 ? (
                                    <div className="p-10 text-center text-sm text-slate-500">{t('لا مبيعات في هذه الفترة')}</div>
                                ) : (
                                    <div className="h-72" dir="ltr">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <LineChart data={trends.data.series}>
                                                <CartesianGrid strokeDasharray="3 3" />
                                                <XAxis dataKey="key" tick={{ fontSize: 11 }} />
                                                <YAxis tick={{ fontSize: 11 }} />
                                                <Tooltip formatter={(value: any) => money(Number(value))} />
                                                <Legend />
                                                <Line type="monotone" dataKey="revenue" name={t('الإيراد')} stroke="#2563eb" dot={false} />
                                                <Line type="monotone" dataKey="profit" name={t('الربح')} stroke="#22c55e" dot={false} />
                                            </LineChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}
                            </div>

                            <div className="mb-5 grid gap-4 lg:grid-cols-2">
                                <div className="card">
                                    <div className="mb-3 font-bold">{t('أعلى الأصناف إيراداً')}</div>
                                    <DataTable
                                        rows={(o.topProducts || []).map((r: any, i: number) => ({ ...r, id: r.productId || String(i) }))}
                                        columns={[
                                            { key: 'name', title: t('الصنف') },
                                            { key: 'revenue', title: t('الإيراد'), render: (r: any) => money(r.revenue) },
                                            { key: 'profit', title: t('الربح'), render: (r: any) => money(r.profit) },
                                            { key: 'marginPct', title: t('الهامش'), render: (r: any) => pct(r.marginPct) },
                                        ]}
                                    />
                                </div>
                                <div className="card">
                                    <div className="mb-3 font-bold">{t('أعمار الديون')}</div>
                                    <div className="h-64" dir="ltr">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={o.receivables.aging}>
                                                <CartesianGrid strokeDasharray="3 3" />
                                                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                                                <YAxis tick={{ fontSize: 11 }} />
                                                <Tooltip formatter={(value: any) => money(Number(value))} />
                                                <Bar dataKey="amount" name={t('المبلغ')} fill="#f59e0b" />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </>
            )}

            {tab === 'quality' && (
                <>
                    {quality.isLoading && <Loading />}
                    {quality.isError && <ErrorBox error={quality.error} onRetry={() => quality.refetch()} />}
                    {q && (
                        <>
                            <div className="mb-5 grid gap-4 md:grid-cols-4">
                                <Kpi label={t('درجة جودة البيانات')} value={`${number(q.summary.score, 0)} ${t('من 100')}`} hint={`${number(q.summary.checkedRecords, 0)} ${t('سجلاً مفحوصاً')}`} />
                                <Kpi label={t('مشاكل عالية الخطورة')} value={number(q.summary.bySeverity.high, 0)} hint={`${number(q.summary.bySeverityRecords.high, 0)} ${t('سجلاً')}`} />
                                <Kpi label={t('مشاكل متوسطة')} value={number(q.summary.bySeverity.medium, 0)} hint={`${number(q.summary.bySeverityRecords.medium, 0)} ${t('سجلاً')}`} />
                                <Kpi label={t('مشاكل منخفضة')} value={number(q.summary.bySeverity.low, 0)} hint={`${number(q.summary.bySeverityRecords.low, 0)} ${t('سجلاً')}`} />
                            </div>

                            {fixable.length > 0 && canApprove && (
                                <div className="card mb-5 flex flex-wrap items-center justify-between gap-3">
                                    <div className="text-sm text-slate-600">
                                        {number(fixable.length, 0)} {t('مشكلة يمكن إصلاحها تلقائياً على بيانات أساسية، بعد موافقتك، وبسجل نشاط لكل واحدة.')}
                                    </div>
                                    <button
                                        className="btn-primary"
                                        disabled={applying}
                                        onClick={() => applyFixes(fixable.map((i: any) => i.proposalId))}
                                    >
                                        {applying ? t('جارٍ الاعتماد…') : t('اعتمد كل الإصلاحات المقترحة')}
                                    </button>
                                </div>
                            )}

                            <div className="space-y-3">
                                {(q.issues || []).map((issue: any) => (
                                    <div className="card" key={issue.id}>
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className={`rounded-full px-2 py-0.5 text-xs ${SEVERITY_CLS[issue.severity] || ''}`}>
                                                        {severityLabel(t, issue.severity)}
                                                    </span>
                                                    <span className="font-bold">{issue.title}</span>
                                                    <span className="text-sm text-slate-500">{number(issue.count, 0)} {t('سجل')}</span>
                                                </div>
                                                <div className="mt-1 text-sm text-slate-600">{issue.detail}</div>
                                                <div className="mt-2 text-xs text-slate-500">
                                                    {issue.records.slice(0, 5).map((r: any) => r.label).join(' · ')}
                                                    {issue.recordsTruncated ? ' …' : ''}
                                                </div>
                                            </div>
                                            {issue.fixable && canApprove ? (
                                                <div className="flex gap-2">
                                                    <button className="btn-secondary" disabled={applying || issue.rejected} onClick={() => applyFixes([issue.proposalId])}>
                                                        {t('اعتمد الإصلاح')}
                                                    </button>
                                                    <button className="btn-secondary" disabled={applying || issue.rejected} onClick={() => startReject(issue.proposalId, issue.fix?.recordLabel || issue.title)}>
                                                        {t('رفض')}
                                                    </button>
                                                </div>
                                            ) : (
                                                <span className="text-xs text-slate-400">{t('مراجعة بشرية: لا يُعدَّل تلقائياً')}</span>
                                            )}
                                        </div>
                                        {issue.fixable && rejecting?.id === issue.proposalId && (
                                            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-slate-700">
                                                <div className="mb-1 font-medium">{t('رفض إصلاح')} «{rejecting.label}»{t(': لن يتغير أي شيء في البيانات، وسيُسجَّل قرارك وسببه في سجل النشاط.')}</div>
                                                <textarea
                                                    className="input min-h-[64px] w-full"
                                                    placeholder={t('سبب الرفض، سطر واحد يكفي')}
                                                    value={rejecting.reason}
                                                    maxLength={300}
                                                    onChange={(e) => setRejecting({ ...rejecting, reason: e.target.value })}
                                                />
                                                <div className="mt-2 flex items-center gap-2">
                                                    <button className="btn-secondary" disabled={applying} onClick={confirmReject}>
                                                        {t('تأكيد الرفض')}
                                                    </button>
                                                    <button className="btn-secondary" disabled={applying} onClick={() => setRejecting(null)}>
                                                        {t('إلغاء')}
                                                    </button>
                                                    <span className="text-slate-500">{t('السبب مطلوب: ٣ أحرف على الأقل')}</span>
                                                </div>
                                            </div>
                                        )}
                                        {issue.fixable && (
                                            <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
                                                <div>
                                                    <span className="font-medium">{t('القيمة الحالية:')}</span> «{String(issue.fix?.before ?? '')}»
                                                    <span className="mx-2">←</span>
                                                    <span className="font-medium">{t('المقترحة:')}</span> «{String(issue.fix?.after ?? '')}»
                                                    <span className="mx-2">·</span>
                                                    {t('الحقل:')} {issue.fix?.field}
                                                </div>
                                                <div className="mt-1">{t('لماذا:')} {issue.fix?.why}</div>
                                                {issue.rejected && (
                                                    <div className="mt-1 text-red-700">
                                                        {t('رُفض هذا الإصلاح بواسطة')} {issue.rejectedBy || t('مستخدم')} {t('في')} {String(issue.rejectedAt || '').slice(0, 10)}
                                                        {issue.rejectReason ? ` — ${t('السبب:')} ${issue.rejectReason}` : ''}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        {!issue.fixable && issue.noAutoFixReason && (
                                            <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{t('لماذا لا يوجد اعتماد تلقائي:')} {issue.noAutoFixReason}</div>
                                        )}
                                    </div>
                                ))}
                                {!(q.issues || []).length && (
                                    <div className="card p-10 text-center text-sm text-slate-500">{t('لا مشاكل: كل الفحوصات نظيفة على هذه البيانات')}</div>
                                )}
                            </div>
                        </>
                    )}
                </>
            )}

            {tab === 'segments' && (
                <>
                    {abc.isLoading && <Loading />}
                    {abc.isError && <ErrorBox error={abc.error} onRetry={() => abc.refetch()} />}
                    {abc.data && (
                        <div className="mb-5 grid gap-4 lg:grid-cols-2">
                            <div className="card">
                                <div className="mb-3 font-bold">{t('تصنيف ABC حسب')} {abc.data.basisLabel}</div>
                                <div className="h-64" dir="ltr">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={['A', 'B', 'C'].map((k) => ({ name: `${t('فئة')} ${k}`, value: abc.data.summary[k].value }))}
                                                dataKey="value"
                                                nameKey="name"
                                                outerRadius={90}
                                                label
                                            >
                                                {['A', 'B', 'C'].map((_, i) => (
                                                    <Cell key={i} fill={COLORS[i]} />
                                                ))}
                                            </Pie>
                                            <Tooltip formatter={(value: any) => money(Number(value))} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                                <div className="mt-2 text-xs text-slate-500">{abc.data.note}</div>
                            </div>
                            <div className="card">
                                <div className="mb-3 font-bold">{t('أعلى الأصناف بالهامش الحقيقي')}</div>
                                <DataTable
                                    rows={(margin.data?.rows || []).slice(0, 10).map((r: any, i: number) => ({ ...r, id: r.key || String(i) }))}
                                    columns={[
                                        { key: 'label', title: t('الصنف') },
                                        { key: 'revenue', title: t('صافي الإيراد'), render: (r: any) => money(r.revenue) },
                                        { key: 'profit', title: t('الربح'), render: (r: any) => money(r.profit) },
                                        { key: 'marginPct', title: t('الهامش'), render: (r: any) => pct(r.marginPct) },
                                    ]}
                                />
                            </div>
                        </div>
                    )}

                    <div className="card">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="font-bold">{t('تقسيم العملاء (RFM)')}</div>
                            <button className="btn-secondary" onClick={() => download('rfm', 'xls')}>
                                {t('تصدير Excel')}
                            </button>
                        </div>
                        {rfm.isLoading && <Loading />}
                        {rfm.isError && <ErrorBox error={rfm.error} onRetry={() => rfm.refetch()} />}
                        {rfm.data && (
                            <>
                                <div className="mb-3 flex flex-wrap gap-2 text-xs">
                                    {Object.entries(rfm.data.summary || {}).map(([segment, count]) => (
                                        <span key={segment} className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">
                                            {segment}: {number(count as number, 0)}
                                        </span>
                                    ))}
                                </div>
                                <DataTable
                                    rows={(rfm.data.rows || []).slice(0, 30).map((r: any) => ({ ...r, id: r.customerId }))}
                                    columns={[
                                        { key: 'customerName', title: t('العميل') },
                                        { key: 'recencyDays', title: t('أيام منذ آخر شراء') },
                                        { key: 'frequency', title: t('الفواتير') },
                                        { key: 'monetary', title: t('الإيراد'), render: (r: any) => money(r.monetary) },
                                        { key: 'segment', title: t('الشريحة') },
                                        { key: 'action', title: t('الإجراء المقترح') },
                                    ]}
                                />
                            </>
                        )}
                    </div>
                </>
            )}

            {tab === 'supply' && (
                <>
                    {purchases.isLoading && <Loading />}
                    {purchases.isError && <ErrorBox error={purchases.error} onRetry={() => purchases.refetch()} />}
                    {purchases.data && purchases.data.empty && (
                        <div className="card mb-5 border-amber-200 bg-amber-50 text-sm text-amber-900">{purchases.data.reason}</div>
                    )}
                    {purchases.data && !purchases.data.empty && (
                        <>
                            <div className="mb-5 grid gap-4 md:grid-cols-4">
                                <Kpi label={t('المشتريات (بدون ضريبة)')} value={money(purchases.data.totals.purchases)} />
                                <Kpi label={t('فواتير الشراء')} value={number(purchases.data.totals.invoices, 0)} />
                                <Kpi label={t('الموردون')} value={number(purchases.data.totals.suppliers, 0)} />
                                <Kpi label={t('متوسط فاتورة الشراء')} value={money(purchases.data.totals.averageInvoice)} />
                            </div>
                            <div className="card mb-5">
                                <div className="mb-3 flex items-center justify-between">
                                    <div className="font-bold">{t('اتجاه المشتريات')}</div>
                                    <button className="btn-secondary" onClick={() => download('purchases', 'xls')}>{t('تصدير Excel')}</button>
                                </div>
                                <div className="h-64" dir="ltr">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={purchases.data.series}>
                                            <CartesianGrid strokeDasharray="3 3" />
                                            <XAxis dataKey="key" tick={{ fontSize: 11 }} />
                                            <YAxis tick={{ fontSize: 11 }} />
                                            <Tooltip formatter={(value: any) => money(Number(value))} />
                                            <Bar dataKey="purchases" name={t('المشتريات')} fill="#0ea5e9" />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                            <div className="mb-5 grid gap-4 lg:grid-cols-2">
                                <div className="card">
                                    <div className="mb-3 font-bold">{t('المشتريات حسب المورد')}</div>
                                    <DataTable
                                        rows={(purchases.data.bySupplier || []).map((r: any, i: number) => ({ ...r, id: r.supplierId || String(i) }))}
                                        columns={[
                                            { key: 'name', title: t('المورد') },
                                            { key: 'purchases', title: t('المشتريات'), render: (r: any) => money(r.purchases) },
                                            { key: 'sharePct', title: t('النسبة'), render: (r: any) => pct(r.sharePct) },
                                        ]}
                                    />
                                </div>
                                <div className="card">
                                    <div className="mb-3 font-bold">{t('المشتريات حسب التصنيف')}</div>
                                    <DataTable
                                        rows={(purchases.data.byCategory || []).map((r: any, i: number) => ({ ...r, id: r.category || String(i) }))}
                                        columns={[
                                            { key: 'category', title: t('التصنيف') },
                                            { key: 'purchases', title: t('المشتريات'), render: (r: any) => money(r.purchases) },
                                            { key: 'quantity', title: t('الكمية'), render: (r: any) => number(r.quantity, 0) },
                                        ]}
                                    />
                                </div>
                            </div>
                        </>
                    )}

                    {stock.isLoading && <Loading />}
                    {stock.isError && <ErrorBox error={stock.error} onRetry={() => stock.refetch()} />}
                    {stock.data && (
                        <>
                            <div className="mb-5 grid gap-4 md:grid-cols-4">
                                <Kpi label={t('قيمة المخزون بالتكلفة')} value={money(stock.data.summary.stockValue)} hint={`${number(stock.data.summary.items, 0)} ${t('صنفاً')}`} />
                                <Kpi label={t('أصناف راكدة')} value={number(stock.data.summary.slowMoving, 0)} hint={`${t('قيمتها')} ${money(stock.data.summary.slowValue)}`} />
                                <Kpi label={t('قرب النفاد')} value={number(stock.data.summary.nearStockout, 0)} hint={t('أيام التغطية أقل من مدة التوريد')} />
                                <Kpi label={t('نفد رصيدها')} value={number(stock.data.summary.outOfStock, 0)} />
                            </div>
                            <div className="card mb-5">
                                <div className="mb-3 font-bold">{t('حركة المخزون أسبوعياً')}</div>
                                {(stock.data.movements || []).length === 0 ? (
                                    <div className="p-10 text-center text-sm text-slate-500">{t('لا حركات مخزون في هذه الفترة')}</div>
                                ) : (
                                    <div className="h-64" dir="ltr">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={stock.data.movements}>
                                                <CartesianGrid strokeDasharray="3 3" />
                                                <XAxis dataKey="key" tick={{ fontSize: 11 }} />
                                                <YAxis tick={{ fontSize: 11 }} />
                                                <Tooltip />
                                                <Legend />
                                                <Bar dataKey="inbound" name={t('داخل')} fill="#22c55e" />
                                                <Bar dataKey="outbound" name={t('خارج')} fill="#ef4444" />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}
                                <div className="mt-2 text-xs text-slate-500">{stock.data.movementsNote}</div>
                            </div>
                            <div className="mb-5 grid gap-4 lg:grid-cols-2">
                                <div className="card">
                                    <div className="mb-3 font-bold">{t('أصناف راكدة (بلا بيع خلال')} {number(stock.data.meta.slowDays, 0)} {t('يوماً)')}</div>
                                    {(stock.data.slowMoving || []).length === 0 ? (
                                        <div className="p-10 text-center text-sm text-slate-500">{t('لا أصناف راكدة في هذه الفترة')}</div>
                                    ) : (
                                        <DataTable
                                            rows={(stock.data.slowMoving || []).slice(0, 12).map((r: any) => ({ ...r, id: r.productId }))}
                                            columns={[
                                                { key: 'name', title: t('الصنف') },
                                                { key: 'stock', title: t('الرصيد'), render: (r: any) => number(r.stock, 0) },
                                                { key: 'value', title: t('القيمة'), render: (r: any) => money(r.value) },
                                                { key: 'daysSinceSale', title: t('أيام بلا بيع'), render: (r: any) => (r.daysSinceSale === null || r.daysSinceSale === undefined ? t('لم يُبع منذ بداية البيانات') : number(r.daysSinceSale, 0)) },
                                            ]}
                                        />
                                    )}
                                </div>
                                <div className="card">
                                    <div className="mb-3 font-bold">{t('قرب النفاد')}</div>
                                    {(stock.data.nearStockout || []).length === 0 ? (
                                        <div className="p-10 text-center text-sm text-slate-500">{t('لا أصناف قريبة من النفاد')}</div>
                                    ) : (
                                        <DataTable
                                            rows={(stock.data.nearStockout || []).slice(0, 12).map((r: any) => ({ ...r, id: r.productId }))}
                                            columns={[
                                                { key: 'name', title: t('الصنف') },
                                                { key: 'stock', title: t('الرصيد'), render: (r: any) => number(r.stock, 0) },
                                                { key: 'dailyRate', title: t('معدل البيع اليومي'), render: (r: any) => number(r.dailyRate, 2) },
                                                { key: 'daysOfCover', title: t('أيام التغطية'), render: (r: any) => (r.daysOfCover === null ? t('غير متاح') : number(r.daysOfCover, 1)) },
                                            ]}
                                        />
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </>
            )}

            {tab === 'collections' && !finance && (
                <div className="card p-10 text-center text-sm text-slate-500">{t('تحتاج صلاحية التقارير المالية لعرض التحصيل')}</div>
            )}

            {tab === 'collections' && finance && (
                <>
                    {collections.isLoading && <Loading />}
                    {collections.isError && <ErrorBox error={collections.error} onRetry={() => collections.refetch()} />}
                    {collections.data && (
                        <>
                            <div className="mb-5 grid gap-4 md:grid-cols-4">
                                <Kpi label={t('إجمالي المستحق')} value={money(collections.data.summary.open)} />
                                <Kpi label={t('المتأخر')} value={money(collections.data.summary.overdue)} hint={`${number(collections.data.summary.overdueCount, 0)} ${t('فاتورة')}`} />
                                <Kpi
                                    label={t('متوسط أيام السداد')}
                                    value={collections.data.summary.averageDaysToPay === null ? t('غير متاح') : number(collections.data.summary.averageDaysToPay, 1)}
                                    hint={collections.data.summary.averageDaysToPayNote}
                                />
                                <Kpi label={t('DSO تقريبي')} value={collections.data.summary.dso === null ? '-' : number(collections.data.summary.dso, 1)} hint={t('نافذة ٩٠ يوماً')} />
                            </div>

                            <div className="mb-5 card">
                                <div className="mb-3 font-bold">{t('التحصيل المتوقع أسبوعياً')}</div>
                                <div className="h-64" dir="ltr">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={collections.data.expectedCollections.weeks}>
                                            <CartesianGrid strokeDasharray="3 3" />
                                            <XAxis dataKey="weekLabel" tick={{ fontSize: 11 }} />
                                            <YAxis tick={{ fontSize: 11 }} />
                                            <Tooltip formatter={(value: any) => money(Number(value))} />
                                            <Legend />
                                            <Line type="monotone" dataKey="expectedCollections" name={t('المتوقع')} stroke="#2563eb" />
                                            <Line type="monotone" dataKey="low" name={t('الحد الأدنى')} stroke="#94a3b8" dot={false} />
                                            <Line type="monotone" dataKey="high" name={t('الحد الأعلى')} stroke="#94a3b8" dot={false} />
                                        </LineChart>
                                    </ResponsiveContainer>
                                </div>
                                <div className="mt-2 space-y-1 text-xs text-slate-500">
                                    {collections.data.expectedCollections.assumptions.map((a: string) => (
                                        <div key={a}>• {a}</div>
                                    ))}
                                </div>
                            </div>

                            <div className="mb-5 card">
                                <div className="mb-3 flex items-center justify-between">
                                    <div className="font-bold">{t('أولويات التحصيل')}</div>
                                    <button className="btn-secondary" onClick={() => download('collections', 'xls')}>
                                        {t('تصدير Excel')}
                                    </button>
                                </div>
                                <DataTable
                                    rows={(collections.data.priorities || []).slice(0, 20).map((r: any) => ({ ...r, id: r.customerId }))}
                                    columns={[
                                        { key: 'customerName', title: t('العميل') },
                                        { key: 'outstanding', title: t('المستحق'), render: (r: any) => money(r.outstanding) },
                                        { key: 'overdue', title: t('المتأخر'), render: (r: any) => money(r.overdue) },
                                        { key: 'oldestDaysLate', title: t('أقدم تأخر') },
                                        { key: 'score', title: t('الأولوية') },
                                        { key: 'reason', title: t('السبب') },
                                    ]}
                                />
                            </div>

                            <div className="card">
                                <div className="mb-3 font-bold">{t('نموذج احتمال التأخر')}</div>
                                {!collections.data.latePaymentModel.ok ? (
                                    <div className="text-sm text-slate-600">{collections.data.latePaymentModel.reason}</div>
                                ) : (
                                    <>
                                        <div className="mb-3 grid gap-3 md:grid-cols-4 text-sm">
                                            <div>{t('تدريب:')} {number(collections.data.latePaymentModel.trainWindow.n, 0)} {t('فاتورة')}</div>
                                            <div>{t('اختبار:')} {number(collections.data.latePaymentModel.testWindow.n, 0)} {t('فاتورة')}</div>
                                            <div>AUC: {number(collections.data.latePaymentModel.metrics.auc, 3)} {t('(خط الأساس 0.500)')}</div>
                                            <div>Brier: {number(collections.data.latePaymentModel.metrics.brier, 3)} {t('(خط الأساس')} {number(collections.data.latePaymentModel.baseline.brier, 3)})</div>
                                        </div>
                                        <DataTable
                                            rows={(collections.data.latePaymentModel.open || []).slice(0, 15).map((r: any) => ({ ...r, id: r.id }))}
                                            columns={[
                                                { key: 'number', title: t('الفاتورة') },
                                                { key: 'customerName', title: t('العميل') },
                                                { key: 'dueDate', title: t('الاستحقاق') },
                                                { key: 'outstanding', title: t('المتبقي'), render: (r: any) => money(r.outstanding) },
                                                { key: 'probability', title: t('احتمال التأخر'), render: (r: any) => pct(r.probability * 100, 0) },
                                                { key: 'risk', title: t('الخطورة') },
                                            ]}
                                        />
                                        <div className="mt-2 text-xs text-slate-500">{collections.data.latePaymentModel.note}</div>
                                    </>
                                )}
                            </div>
                        </>
                    )}
                </>
            )}

            {tab === 'forecast' && (
                <>
                    {salesForecast.isLoading && <Loading />}
                    {salesForecast.isError && <ErrorBox error={salesForecast.error} onRetry={() => salesForecast.refetch()} />}
                    {salesForecast.data && salesForecast.data.empty && (
                        <div className="card mb-5 border-amber-200 bg-amber-50 text-sm text-amber-900">{salesForecast.data.reason}</div>
                    )}
                    {salesForecast.data && !salesForecast.data.empty && (
                        <div className="card mb-5">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <div className="font-bold">{t('توقّع المبيعات الأسبوعية')}</div>
                                <div className="text-xs text-slate-500">
                                    {t('النموذج:')} {salesForecast.data.forecast.modelLabel} · {t('تاريخ')} {number(salesForecast.data.weeks, 0)} {t('أسبوعاً')}
                                    {salesForecast.data.forecast.improvementPct !== null ? ` · ${t('تحسّن عن خط الأساس')} ${pct(salesForecast.data.forecast.improvementPct)}` : ''}
                                </div>
                            </div>
                            <div className="h-64" dir="ltr">
                                <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={[
                                        ...salesForecast.data.forecast.history.slice(-12).map((h: any) => ({ label: h.date, actual: h.value })),
                                        ...salesForecast.data.forecast.forecast.map((f: any) => ({ label: f.label, forecast: f.value, low: f.low, high: f.high })),
                                    ]}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                                        <YAxis tick={{ fontSize: 11 }} />
                                        <Tooltip formatter={(value: any) => money(Number(value))} />
                                        <Legend />
                                        <Line type="monotone" dataKey="actual" name={t('فعلي')} stroke="#94a3b8" />
                                        <Line type="monotone" dataKey="forecast" name={t('متوقع')} stroke="#2563eb" />
                                        <Line type="monotone" dataKey="low" name={t('الحد الأدنى')} stroke="#cbd5e1" dot={false} />
                                        <Line type="monotone" dataKey="high" name={t('الحد الأعلى')} stroke="#cbd5e1" dot={false} />
                                    </LineChart>
                                </ResponsiveContainer>
                            </div>
                            <div className="mt-2 overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="text-slate-500">
                                            <th className="p-1 text-right">{t('النموذج')}</th>
                                            <th className="p-1">MAE</th>
                                            <th className="p-1">RMSE</th>
                                            <th className="p-1">{t('أساس؟')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(salesForecast.data.forecast.backtest.scores || []).map((row: any) => (
                                            <tr key={row.name} className={row.name === salesForecast.data.forecast.model ? 'bg-blue-50' : ''}>
                                                <td className="p-1">{row.label}</td>
                                                <td className="p-1 text-center">{number(row.mae, 2)}</td>
                                                <td className="p-1 text-center">{number(row.rmse, 2)}</td>
                                                <td className="p-1 text-center">{row.baseline ? t('نعم') : t('لا')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="mt-2 space-y-1 text-xs text-slate-500">
                                <div>{t('تحقق التسرب:')} {salesForecast.data.forecast.backtest.leakageChecked ? t('كل طية تدرّبت قبل نافذة اختبارها') : t('غير متحقق')}</div>
                                {(salesForecast.data.forecast.drivers || []).map((d: string) => <div key={d}>• {d}</div>)}
                                <div>{salesForecast.data.note}</div>
                            </div>
                        </div>
                    )}

                    {demand.isLoading && <Loading />}
                    {demand.isError && <ErrorBox error={demand.error} onRetry={() => demand.refetch()} />}
                    {demand.data && (
                        <>
                            {(demand.data.items || []).map((item: any) => (
                                <div className="card mb-5" key={item.productId}>
                                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                        <div className="font-bold">
                                            {item.name} <span className="text-xs text-slate-500">{item.sku}</span>
                                        </div>
                                        <div className="text-xs text-slate-500">
                                            {t('النموذج:')} {item.forecast.modelLabel} · {t('الرصيد')} {number(item.stock, 0)}
                                            {item.stockout ? ` · ${t('احتمال النفاد خلال ١٤ يوماً')} ${pct(item.stockout.probability * 100, 0)}` : ''}
                                        </div>
                                    </div>
                                    <div className="h-56" dir="ltr">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={[...item.forecast.history.slice(-12).map((h: any) => ({ label: h.date, actual: h.value })), ...item.forecast.forecast.map((f: any) => ({ label: f.label, forecast: f.value, low: f.low, high: f.high }))]}>
                                                <CartesianGrid strokeDasharray="3 3" />
                                                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                                                <YAxis tick={{ fontSize: 11 }} />
                                                <Tooltip />
                                                <Legend />
                                                <Bar dataKey="actual" name={t('فعلي')} fill="#94a3b8" />
                                                <Bar dataKey="forecast" name={t('متوقع')} fill="#2563eb" />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                    <div className="mt-2 overflow-x-auto">
                                        <table className="w-full text-sm">
                                            <thead>
                                                <tr className="text-slate-500">
                                                    <th className="p-1 text-right">{t('النموذج')}</th>
                                                    <th className="p-1">MAE</th>
                                                    <th className="p-1">RMSE</th>
                                                    <th className="p-1">{t('أساس؟')}</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {(item.forecast.backtest.scores || []).map((s: any) => (
                                                    <tr key={s.name} className={s.name === item.forecast.model ? 'bg-blue-50' : ''}>
                                                        <td className="p-1">{s.label}</td>
                                                        <td className="p-1 text-center">{number(s.mae, 2)}</td>
                                                        <td className="p-1 text-center">{number(s.rmse, 2)}</td>
                                                        <td className="p-1 text-center">{s.baseline ? t('نعم') : t('لا')}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="mt-2 space-y-1 text-xs text-slate-500">
                                        <div>{t('تحقق التسرب:')} {item.forecast.backtest.leakageChecked ? t('كل طية تدرّبت قبل نافذة اختبارها') : t('غير متحقق')}</div>
                                        {(item.forecast.drivers || []).map((d: string) => (
                                            <div key={d}>• {d}</div>
                                        ))}
                                        <div>{item.forecast.note}</div>
                                    </div>
                                </div>
                            ))}

                            {finance && cashflow.data && (
                                <div className="card">
                                    <div className="mb-3 font-bold">{t('التدفق النقدي المتوقع')}</div>
                                    <div className="h-64" dir="ltr">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={cashflow.data.weeks}>
                                                <CartesianGrid strokeDasharray="3 3" />
                                                <XAxis dataKey="weekLabel" tick={{ fontSize: 11 }} />
                                                <YAxis tick={{ fontSize: 11 }} />
                                                <Tooltip formatter={(value: any) => money(Number(value))} />
                                                <Legend />
                                                <Bar dataKey="expectedCollections" name={t('تحصيل متوقع')} fill="#22c55e" />
                                                <Bar dataKey="expectedOutflow" name={t('تدفق خارج')} fill="#ef4444" />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                    <div className="mt-2 space-y-1 text-xs text-slate-500">
                                        {(cashflow.data.assumptions || []).map((a: string) => (
                                            <div key={a}>• {a}</div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </>
            )}
        </>
    );
}
