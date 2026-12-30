import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';

import { money } from '../lib/format';
import { Badge, Loading, PageHeader } from '../components/ui';

export default function Journal() {
    const { t } = useI18n();
    const query = useQuery({

        queryKey: ['journal'],
        queryFn: () => api.get('/accounting/entries'),
    });

    const accountsQ = useQuery({ queryKey: ['accounts'], queryFn: () => api.get('/accounting/accounts') });
    const names: Record<string, string> = {};
    ((accountsQ.data as any[]) || []).forEach((a: any) => { names[a.id] = `${a.code} - ${a.name}`; });

    if (query.isLoading) return <Loading />;

    return (
        <>
             <PageHeader
                title={t('القيود اليومية')}
                description={t('القيود اليدوية والتلقائية الناتجة عن الفواتير والتحصيل')}
             />

             <div className="space-y-4">
                {(query.data || []).map((entry: any) => (
                    <div className="card" key={entry.id}>
                       <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-
3">
                           <div className="flex flex-wrap items-baseline gap-2">
                               <span className="font-bold">{entry.number}</span>
                               <span className="text-sm text-slate-500">{entry.date}</span>
                           </div>
                           <Badge status={entry.status} />
                       </div>
                       <p className="my-3 text-sm">{entry.description || '-'}</p>
                       <div className="space-y-2 md:hidden">
                           {(entry.lines || []).map((line: any) => {
                               const isDebit = Number(line.debit) > 0;
                               return (
                                   <div
                                       key={line.id}
                                       className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                                   >
                                       <div className="min-w-0">
                                           <div className="font-medium text-slate-800">
                                               {names[line.accountId] || line.accountId}
                                           </div>
                                           {line.description ? (
                                               <div className="text-xs text-slate-500">{line.description}</div>
                                           ) : null}
                                       </div>
                                       <div className="shrink-0 text-left">
                                           <div className="font-bold text-slate-800">
                                               {money(isDebit ? line.debit : line.credit)}
                                           </div>
                                           <div className="text-xs text-slate-500">
                                               {isDebit ? t('مدين') : t('دائن')}
                                           </div>
                                       </div>
                                   </div>
                               );
                           })}
                           <div className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold">
                               <div className="mb-1">{t('الإجمالي')}</div>
                               <div className="flex items-center justify-between gap-3">
                                   <span className="font-normal text-slate-500">{t('مدين')}</span>
                                   <span>{money(entry.totalDebit)}</span>
                               </div>
                               <div className="flex items-center justify-between gap-3">
                                   <span className="font-normal text-slate-500">{t('دائن')}</span>
                                   <span>{money(entry.totalCredit)}</span>
                               </div>
                           </div>
                       </div>

                       <div className="hidden overflow-x-auto md:block">
                           <table className="table">
                               <thead>
                                   <tr>
                                       <th>{t('الحساب')}</th>
                                       <th>{t('البيان')}</th>

                                       <th>{t('مدين')}</th>
                                       <th>{t('دائن')}</th>

                                   </tr>
                               </thead>
                               <tbody>
                                   {(entry.lines || []).map((line: any) => (

                                       <tr key={line.id}>
                                           <td>{names[line.accountId] || line.accountId}</td>
                                           <td>{line.description || '-'}</td>
                                           <td>{money(line.debit)}</td>
                                           <td>{money(line.credit)}</td>
                                       </tr>
                                   ))}
                                   <tr className="font-bold">

                                       <td colSpan={2}>{t('الإجمالي')}</td>
                                       <td>{money(entry.totalDebit)}</td>
                                       <td>{money(entry.totalCredit)}</td>
                                   </tr>
                               </tbody>
                           </table>
                       </div>
                    </div>
                ))}
            </div>
         </>

    );
}
