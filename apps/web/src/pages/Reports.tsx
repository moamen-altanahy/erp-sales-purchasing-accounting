import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { money, today } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Loading, PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';

export default function Reports() {
    const { t } = useI18n();
    const { can } = useAuth();
    const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
    const [to, setTo] = useState(today());
    const [asOf, setAsOf] = useState(today());
    const [tab, setTab] = useState('products');
    const finance = can('reports.finance');

    const summary = useQuery({
        queryKey: ['sales-summary', from, to],
        queryFn: () => api.get('/reports/sales-summary', { params: { from, to } }),
    });
    const products = useQuery({
        queryKey: ['sales-products', from, to],
        queryFn: () => api.get('/reports/sales-by-product', { params: { from, to } }),
    });
    const customers = useQuery({
        queryKey: ['sales-customers', from, to],
        queryFn: () => api.get('/reports/sales-by-customer', { params: { from, to } }),
    });
    const profit = useQuery({
        queryKey: ['profit-loss', from, to],
        queryFn: () => api.get('/reports/profit-loss', { params: { from, to } }),
    });
    const aging = useQuery({
        queryKey: ['aging'],
        queryFn: () => api.get('/reports/customer-aging'),
    });
    const balance = useQuery({
        queryKey: ['balance-sheet', asOf],
        queryFn: () => api.get('/accounting/balance-sheet', { params: { asOf } }),
        enabled: tab === 'balance',
    });
    const cash = useQuery({
        queryKey: ['cash-flow', from, to],
        queryFn: () => api.get('/accounting/cash-flow', { params: { from, to } }),
        enabled: tab === 'cash',
    });

    if (summary.isLoading || products.isLoading || customers.isLoading || profit.isLoading || aging.isLoading) {
        return <Loading />;
    }

    const stats = [
        [t('إجمالي المبيعات'), summary.data?.summary?.total],
        [t('المدفوع'), summary.data?.summary?.paid],
        [t('المستحق'), summary.data?.summary?.outstanding],
        [t('صافي الربح'), profit.data?.netProfit],
    ];

    const tabs: string[][] = [
        ['products', t('حسب الصنف')],
        ['customers', t('حسب العميل')],
        ['profit', t('الأرباح والخسائر')],
        ['aging', t('أعمار الديون')],
    ];
    if (finance) {
        tabs.push(['balance', t('المركز المالي')]);
        tabs.push(['cash', t('التدفقات النقدية')]);
    }

    const bs = balance.data;
    const cf = cash.data;

    return (
        <>
            <PageHeader title={t('التقارير والتحليلات')} description={t('تحليل المبيعات والعملاء والربحية والقوائم المالية')} />

            <div className="card mb-5 grid gap-4 md:grid-cols-3">
                <div>
                    <label className="label">{t('من')}</label>
                    <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                    <label className="label">{t('إلى')}</label>
                    <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
                <div>
                    <label className="label">{t('تاريخ المركز المالي')}</label>
                    <input className="input" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
                </div>
            </div>

            <div className="mb-5 grid gap-4 md:grid-cols-4">
                {stats.map(([label, value]) => (
                    <div className="card" key={String(label)}>
                        <div className="text-sm text-slate-500">{label}</div>
                        <div className="mt-2 text-xl font-bold">{money(Number(value || 0))}</div>
                    </div>
                ))}
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
                {tabs.map(([key, label]) => (
                    <button key={key} className={tab === key ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab(key)}>
                        {label}
                    </button>
                ))}
            </div>

            {tab === 'products' && (
                <DataTable
                    rows={products.data || []}
                    columns={[
                        { key: 'sku', title: 'SKU' },
                        { key: 'name', title: t('الصنف') },
                        { key: 'quantity', title: t('الكمية') },
                        { key: 'netSales', title: t('صافي المبيعات'), render: (row: any) => money(row.netSales) },
                        { key: 'cost', title: t('التكلفة'), render: (row: any) => money(row.cost) },
                        { key: 'profit', title: t('الربح'), render: (row: any) => money(row.profit) },
                    ]}
                />
            )}

            {tab === 'customers' && (
                <DataTable
                    rows={customers.data || []}
                    columns={[
                        { key: 'code', title: t('الكود') },
                        { key: 'name', title: t('العميل') },
                        { key: 'invoices', title: t('الفواتير') },
                        { key: 'sales', title: t('المبيعات'), render: (row: any) => money(row.sales) },
                        { key: 'paid', title: t('المدفوع'), render: (row: any) => money(row.paid) },
                        { key: 'outstanding', title: t('المستحق'), render: (row: any) => money(row.outstanding) },
                    ]}
                />
            )}

            {tab === 'profit' && (
                <>
                    <div className="mb-4 grid gap-4 md:grid-cols-3">
                        <div className="card">
                            <div className="text-sm text-slate-500">{t('الإيرادات')}</div>
                            <div className="mt-2 text-xl font-bold text-green-700">{money(profit.data?.revenue || 0)}</div>
                        </div>
                        <div className="card">
                            <div className="text-sm text-slate-500">{t('المصروفات')}</div>
                            <div className="mt-2 text-xl font-bold text-red-700">{money(profit.data?.expenses || 0)}</div>
                        </div>
                        <div className="card">
                            <div className="text-sm text-slate-500">{t('صافي الربح')}</div>
                            <div className="mt-2 text-xl font-bold">{money(profit.data?.netProfit || 0)}</div>
                        </div>
                    </div>
                    <DataTable
                        rows={profit.data?.rows || []}
                        columns={[
                            { key: 'code', title: t('الحساب') },
                            { key: 'name', title: t('الاسم') },
                            { key: 'type', title: t('النوع'), render: (row: any) => (row.type === 'revenue' ? t('إيراد') : t('مصروف')) },
                            { key: 'amount', title: t('المبلغ'), render: (row: any) => money(row.amount) },
                        ]}
                    />
                </>
            )}

            {tab === 'aging' && (
                <DataTable
                    rows={aging.data || []}
                    columns={[
                        { key: 'code', title: t('الكود') },
                        { key: 'name', title: t('العميل') },
                        { key: 'current', title: t('غير مستحق'), render: (row: any) => money(row.current) },
                        { key: 'days1To30', title: t('1-30 يوم'), render: (row: any) => money(row.days1To30) },
                        { key: 'days31To60', title: t('31-60 يوم'), render: (row: any) => money(row.days31To60) },
                        { key: 'days61To90', title: t('61-90 يوم'), render: (row: any) => money(row.days61To90) },
                        { key: 'over90', title: t('أكثر من 90'), render: (row: any) => money(row.over90) },
                        { key: 'total', title: t('الإجمالي'), render: (row: any) => money(row.total) },
                    ]}
                />
            )}

            {tab === 'balance' && (
                <>
                    {balance.isLoading && <Loading />}
                    {bs && (
                        <>
                            <div className="mb-4 grid gap-4 md:grid-cols-3">
                                <div className="card">
                                    <div className="text-sm text-slate-500">{t('إجمالي الأصول')}</div>
                                    <div className="mt-2 text-xl font-bold">{money(bs.totalAssets)}</div>
                                </div>
                                <div className="card">
                                    <div className="text-sm text-slate-500">{t('إجمالي الالتزامات')}</div>
                                    <div className="mt-2 text-xl font-bold">{money(bs.totalLiabilities)}</div>
                                </div>
                                <div className="card">
                                    <div className="text-sm text-slate-500">{t('حقوق الملكية')}</div>
                                    <div className="mt-2 text-xl font-bold">{money(bs.totalEquity)}</div>
                                </div>
                            </div>
                            <div className="card mb-5 text-sm">
                                {bs.balanced ? (
                                    <span className="text-green-700">{t('الميزانية متوازنة: الأصول = الالتزامات + حقوق الملكية')}</span>
                                ) : (
                                    <span className="text-red-700">{t('تحذير: الميزانية غير متوازنة')}</span>
                                )}
                            </div>
                            <div className="grid gap-5 md:grid-cols-2">
                                <div className="card">
                                    <h3 className="mb-3 font-bold">{t('الأصول')}</h3>
                                    <table className="w-full text-sm">
                                        <tbody>
                                            {bs.assets.map((row: any) => (
                                                <tr key={row.code}>
                                                    <td className="py-1 break-words text-slate-600">{row.code} {row.name}</td>
                                                    <td className="py-1 whitespace-nowrap text-left">{money(row.amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="card">
                                    <h3 className="mb-3 font-bold">{t('الالتزامات وحقوق الملكية')}</h3>
                                    <table className="w-full text-sm">
                                        <tbody>
                                            {[...bs.liabilities, ...bs.equity].map((row: any, index: number) => (
                                                <tr key={`${row.code}-${index}`}>
                                                    <td className="py-1 break-words text-slate-600">{row.code} {row.name}</td>
                                                    <td className="py-1 whitespace-nowrap text-left">{money(row.amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </>
                    )}
                </>
            )}

            {tab === 'cash' && (
                <>
                    {cash.isLoading && <Loading />}
                    {cf && (
                        <>
                            <div className="mb-4 grid gap-4 md:grid-cols-3">
                                <div className="card">
                                    <div className="text-sm text-slate-500">{t('رصيد أول الفترة')}</div>
                                    <div className="mt-2 text-xl font-bold">{money(cf.openingBalance)}</div>
                                </div>
                                <div className="card">
                                    <div className="text-sm text-slate-500">{t('صافي التغير')}</div>
                                    <div className="mt-2 text-xl font-bold">{money(cf.netChange)}</div>
                                </div>
                                <div className="card">
                                    <div className="text-sm text-slate-500">{t('رصيد آخر الفترة')}</div>
                                    <div className="mt-2 text-xl font-bold">{money(cf.closingBalance)}</div>
                                </div>
                            </div>
                            <DataTable
                                rows={cf.lines || []}
                                columns={[
                                    { key: 'label', title: t('البند') },
                                    { key: 'inflow', title: t('داخل'), render: (row: any) => money(row.inflow) },
                                    { key: 'outflow', title: t('خارج'), render: (row: any) => money(row.outflow) },
                                    { key: 'net', title: t('الصافي'), render: (row: any) => money(row.net) },
                                ]}
                            />
                        </>
                    )}
                </>
            )}
        </>
    );
}
