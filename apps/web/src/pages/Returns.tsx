import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';
import { money, today } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';

export default function Returns() {
    const { t } = useI18n();
    const { can } = useAuth();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [invoiceId, setInvoiceId] = useState('');
    const [refundMethod, setRefundMethod] = useState('cash');
    const [reason, setReason] = useState('');
    const [quantities, setQuantities] = useState<Record<string, number>>({});

    const returns = useQuery({ queryKey: ['returns'], queryFn: () => api.get('/returns') });
    const invoices = useQuery({ queryKey: ['invoices'], queryFn: () => api.get('/invoices', { params: { limit: 100 } }) });
    const invoice = useQuery({
        queryKey: ['invoice', invoiceId],
        queryFn: () => api.get(`/invoices/${invoiceId}`),
        enabled: !!invoiceId,
    });

    const create = useMutation({
        mutationFn: (body: any) => api.post('/returns', body),
        onSuccess: () => {
            toast.success(t('تم تسجيل المرتجع وعكس القيد وتحديث المخزون'));
            setOpen(false);
            setInvoiceId('');
            setQuantities({});
            queryClient.invalidateQueries({ queryKey: ['returns'] });
            queryClient.invalidateQueries({ queryKey: ['invoices'] });
            queryClient.invalidateQueries({ queryKey: ['products'] });
        },
        onError: (error: Error) => toast.error(error.message),
    });

    if (returns.isLoading) return <Loading />;

    const sellable = (invoices.data?.items || []).filter((row: any) => ['posted', 'partially_paid', 'paid'].includes(row.status));
    const lines = (invoice.data?.items || []).map((item: any) => ({
        ...item,
        remaining: Number(item.quantity) - Number(item.returnedQty || 0),
    }));

    return (
        <>
            <PageHeader
                title={t('مرتجعات المبيعات')}
                description={t('إرجاع أصناف من فاتورة مرحلة، مع إشعار دائن وعكس المخزون والتكلفة')}
                action={
                    can('returns.write') && (
                        <button className="btn-primary" onClick={() => setOpen(true)}>
                            <Plus className="h-4 w-4" /> {t('مرتجع جديد')}
                        </button>
                    )
                }
            />

            <DataTable
                rows={returns.data || []}
                columns={[
                    { key: 'number', title: t('الرقم') },
                    { key: 'invoice', title: t('الفاتورة'), render: (row: any) => row.invoice?.number },
                    { key: 'date', title: t('التاريخ') },
                    { key: 'total', title: t('الإجمالي'), render: (row: any) => money(row.total) },
                    { key: 'refundAmount', title: t('المردود'), render: (row: any) => money(row.refundAmount) },
                    { key: 'reason', title: t('السبب') },
                ]}
            />

            <Modal open={open} title={t('مرتجع مبيعات')} onClose={() => setOpen(false)}>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        const items = Object.entries(quantities)
                            .filter(([, qty]) => Number(qty) > 0)
                            .map(([invoiceItemId, qty]) => ({ invoiceItemId, quantity: Number(qty) }));
                        create.mutate({ invoiceId, date: today(), refundMethod, reason, items });
                    }}
                >
                    <div className="grid gap-4 md:grid-cols-2">
                        <div>
                            <label className="label">{t('الفاتورة')}</label>
                            <select className="input" value={invoiceId} onChange={(e) => { setInvoiceId(e.target.value); setQuantities({}); }} required>
                                <option value="">{t('اختر الفاتورة')}</option>
                                {sellable.map((row: any) => (
                                    <option key={row.id} value={row.id}>
                                        {row.number} - {row.customer?.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="label">{t('طريقة رد المبلغ')}</label>
                            <select className="input" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
                                <option value="cash">{t('نقدي')}</option>
                                <option value="bank">{t('بنك')}</option>
                            </select>
                        </div>
                        <div className="md:col-span-2">
                            <label className="label">{t('السبب')}</label>
                            <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
                        </div>
                    </div>

                    {!!lines.length && (
                        <table className="mt-5 w-full text-sm">
                            <thead>
                                <tr className="text-slate-500">
                                    <th className="text-right">{t('الصنف')}</th>
                                    <th>{t('الكمية')}</th>
                                    <th>{t('مرتجع سابق')}</th>
                                    <th>{t('كمية الإرجاع')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lines.map((line: any) => (
                                    <tr key={line.id} className="border-t">
                                        <td className="py-2">{line.description}</td>
                                        <td className="text-center">{Number(line.quantity)}</td>
                                        <td className="text-center">{Number(line.returnedQty || 0)}</td>
                                        <td className="text-center">
                                            <input
                                                className="input w-24 text-center"
                                                type="number"
                                                min={0}
                                                max={line.remaining}
                                                step="0.001"
                                                value={quantities[line.id] ?? 0}
                                                onChange={(e) => setQuantities({ ...quantities, [line.id]: Number(e.target.value) })}
                                            />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}

                    <div className="mt-5 flex justify-end">
                        <button className="btn-primary" disabled={create.isPending || !invoiceId}>
                            {t('تسجيل المرتجع')}
                        </button>
                    </div>
                </form>
            </Modal>
        </>
    );
}
