import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../lib/i18n';
import {
    AlertTriangle,
    Banknote,

    FileText,
    Users,
} from 'lucide-react';
import {
    Area,

    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,

    XAxis,
    YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { Loading, PageHeader, Badge } from '../components/ui';
import { DataTable } from '../components/DataTable';

export default function Dashboard() {
    const { t } = useI18n();
    const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
        queryKey: ['dashboard'],
        queryFn: () => api.get('/reports/dashboard'),

    });

    if (isLoading) return <Loading />;

    // A failed load used to fall through to the cards below, which then read 0.00 and looked like a
    // company with no trading history. Say what happened instead, and give the visitor a way back.
    if (isError || !data) {
        const message = String((error as Error)?.message || '');
        const busy = message.includes('Too Many Requests') || message.includes('429');
        return (
            <>
                <PageHeader title={t('لوحة التحكم')} description={t('ملخص الأداء المالي والمبيعات')} />
                <div className="card space-y-3 text-center">
                    <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
                    <p className="font-semibold">
                        {busy ? t('الخادم مشغول الآن، لم تُحمّل الأرقام') : t('تعذر تحميل أرقام اللوحة')}
                    </p>
                    <p className="text-sm text-slate-500" dir="auto">
                        {busy
                            ? t('طلبات كثيرة في وقت واحد من نفس الشبكة. انتظر لحظة ثم أعد المحاولة.')
                            : message || t('لم يصل رد من الخادم.')}
                    </p>
                    <button className="btn" onClick={() => refetch()} disabled={isFetching}>
                        {isFetching ? t('جارٍ إعادة المحاولة…') : t('إعادة المحاولة')}
                    </button>
                </div>
            </>
        );
    }

    const cards = [
        {
             title: t('مبيعات الشهر'),
             value: money(data?.monthlySales),

             icon: Banknote,
             color: 'text-green-600 bg-green-50',
        },
        {
             title: t('المبالغ المستحقة'),
             value: money(data?.receivables),
             icon: FileText,

             color: 'text-amber-600 bg-amber-50',
        },

         {
              title: t('فواتير الشهر'),

              value: data?.monthlyInvoices || 0,
              icon: FileText,
              color: 'text-blue-600 bg-blue-50',
         },
         {
              title: t('عملاء نشطون'),

              value: data?.activeCustomers || 0,
              icon: Users,
              color: 'text-violet-600 bg-violet-50',
         },

    ];

    return (
         <>

              <PageHeader
                title={t('لوحة التحكم')}
                description={t('ملخص الأداء المالي والمبيعات')}
              />

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {cards.map((card) => {
                    const Icon = card.icon;
                    return (
                         <div className="card flex items-center gap-4" key={card.title}>
                           <div className={`rounded-xl p-3 ${card.color}`}>

                               <Icon />
                           </div>
                           <div>
                               <div className="text-sm text-slate-500">{card.title}</div>

                               <div className="mt-1 text-xl font-bold">{card.value}</div>
                           </div>
                         </div>
                    );
                })}

              </div>

              {Number(data?.lowStockCount) > 0 && (
                <div className="mt-5 flex items-center gap-3 rounded-xl border border-amber-200 bg-

amber-50 p-4 text-amber-800">
                    <AlertTriangle />
                    {t('يوجد')} {data.lowStockCount} {t('صنف وصل إلى حد إعادة الطلب.')}

    </div>
)}

<div className="mt-5 grid gap-5 xl:grid-cols-3">
    <div className="card xl:col-span-2">
        <h2 className="mb-5 font-bold">{t('المبيعات خلال 30 يوًما')}</h2>

        <div className="h-72">
           <ResponsiveContainer width="100%" height="100%">
               <AreaChart data={data?.dailySales || []}>
                   <defs>
                        <linearGradient id="sales" x1="0" x2="0" y1="0" y2="1">
                           <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3} />

                           <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                        </linearGradient>
                   </defs>
                   <CartesianGrid strokeDasharray="3 3" />

                   <XAxis dataKey="date" fontSize={10} tickMargin={8} minTickGap={24} />
                   <YAxis
                        fontSize={10}
                        width={44}
                        tickMargin={8}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value: number) =>
                            Math.abs(value) >= 1000
                                ? `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`
                                : String(value)
                        }
                   />
                   <Tooltip formatter={(value) => money(Number(value))} />
                   <Area
                        dataKey="total"

                        stroke="#2563eb"
                        fill="url(#sales)"
                        strokeWidth={2}
                   />

               </AreaChart>
           </ResponsiveContainer>
        </div>
    </div>

    <div className="card">

        <h2 className="mb-4 font-bold">{t('الأصناف الأعلى مبيًعا')}</h2>
        <div className="space-y-4">
           {(data?.topProducts || []).map((product: any) => (
               <div key={product.id} className="border-b pb-3 last:border-0">
                   <div className="font-medium">{product.name}</div>

                   <div className="mt-1 flex justify-between text-xs text-slate-500">
                        <span>{product.quantity} {t('قطعة')}</span>
                        <span>{money(product.sales)}</span>
                   </div>

               </div>
           ))}
        </div>

                </div>
            </div>

            <div className="mt-5">
                <h2 className="mb-4 font-bold">{t('أحدث الفواتير')}</h2>
                <DataTable
                    rows={(data?.recentInvoices || []).map((invoice: any) => ({ ...invoice }))}
                    columns={[
                        { key: 'number', title: t('الرقم') },
                        { key: 'customerName', title: t('العميل') },
                        { key: 'date', title: t('التاريخ') },
                        { key: 'total', title: t('الإجمالي'), render: (row: any) => money(row.total) },
                        { key: 'status', title: t('الحالة'), render: (row: any) => <Badge status={row.status} /> },
                    ]}
                />
            </div>
         </>
    );
}
