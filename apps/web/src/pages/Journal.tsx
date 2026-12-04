import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

import { money } from '../lib/format';
import { Badge, Loading, PageHeader } from '../components/ui';

export default function Journal() {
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
                title="القيود اليومية"
                description="القيود اليدوية والتلقائية الناتجة عن الفواتير والتحصيل"
             />

             <div className="space-y-4">
                {(query.data || []).map((entry: any) => (
                    <div className="card" key={entry.id}>
                       <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-
3">
                           <div>
                               <span className="font-bold">{entry.number}</span>
                               <span className="mr-3 text-sm text-slate-500">
                                   {entry.date}

                               </span>
                           </div>
                           <Badge status={entry.status} />
                       </div>
                       <p className="my-3 text-sm">{entry.description || '-'}</p>
                       <div className="overflow-x-auto">
                           <table className="table">
                               <thead>
                                   <tr>
                                       <th>الحساب</th>
                                       <th>البيان</th>

                                       <th>مدين</th>
                                       <th>دائن</th>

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

                                       <td colSpan={2}>الإجمالي</td>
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
