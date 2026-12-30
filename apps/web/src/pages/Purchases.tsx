import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Badge, Loading, Modal, PageHeader } from '../components/ui';
import { money, today } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';

const blankLine = { productId: '', quantity: 1, unitCost: 0, taxRate: 14 };

export default function Purchases() {
    const { t } = useI18n();
    const { can } = useAuth();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [payFor, setPayFor] = useState<any>(null);
    const [payAmount, setPayAmount] = useState('');
    const [payMethod, setPayMethod] = useState('cash');
    const [form, setForm] = useState<any>({ supplierId: '', date: today(), supplierRef: '', notes: '', items: [{ ...blankLine }] });

    const purchases = useQuery({ queryKey: ['purchases'], queryFn: () => api.get('/purchases') });
    const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => api.get('/suppliers', { params: { limit: 200 } }) });
    const products = useQuery({ queryKey: ['products'], queryFn: () => api.get('/products', { params: { limit: 200 } }) });

    const refresh = () => {
        queryClient.invalidateQueries({ queryKey: ['purchases'] });
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['inventory'] });
    };

    const create = useMutation({
        mutationFn: (body: any) => api.post('/purchases', body),
        onSuccess: () => {
            toast.success(t('تم حفظ فاتورة الشراء كمسودة'));
            setOpen(false);
            setForm({ supplierId: '', date: today(), supplierRef: '', notes: '', items: [{ ...blankLine }] });
            refresh();
        },
        onError: (error: Error) => toast.error(error.message),
    });
    const post = useMutation({
        mutationFn: (id: string) => api.post(`/purchases/${id}/post`),
        onSuccess: () => {
            toast.success(t('تم ترحيل فاتورة الشراء وتحديث المخزون والتكلفة'));
            refresh();
        },
        onError: (error: Error) => toast.error(error.message),
    });
    const cancel = useMutation({
        mutationFn: (id: string) => api.post(`/purchases/${id}/cancel`),
        onSuccess: () => {
            toast.success(t('تم إلغاء فاتورة الشراء'));
            refresh();
        },
        onError: (error: Error) => toast.error(error.message),
    });
    const pay = useMutation({
        mutationFn: (body: any) => api.post('/purchases/payments', body),
        onSuccess: () => {
            toast.success(t('تم تسجيل الدفعة للمورد'));
            setPayFor(null);
            setPayAmount('');
            refresh();
        },
        onError: (error: Error) => toast.error(error.message),
    });

    if (purchases.isLoading) return <Loading />;
    const rows = purchases.data || [];

    const updateLine = (index: number, patch: any) => {
        const items = form.items.map((line: any, i: number) => (i === index ? { ...line, ...patch } : line));
        setForm({ ...form, items });
    };

    return (
        <>
            <PageHeader
                title={t('فواتير الشراء')}
                description={t('شراء الأصناف من الموردين، مع تحديث المخزون ومتوسط التكلفة عند الترحيل')}
                action={
                    can('purchases.write') && (
                        <button className="btn-primary" onClick={() => setOpen(true)}>
                            <Plus className="h-4 w-4" /> {t('فاتورة شراء')}
                        </button>
                    )
                }
            />

            <DataTable
                rows={rows}
                columns={[
                    { key: 'number', title: t('الرقم') },
                    { key: 'supplier', title: t('المورد'), render: (row: any) => row.supplier?.name },
                    { key: 'date', title: t('التاريخ') },
                    { key: 'total', title: t('الإجمالي'), render: (row: any) => money(row.total) },
                    { key: 'paidAmount', title: t('المدفوع'), render: (row: any) => money(row.paidAmount) },
                    { key: 'status', title: t('الحالة'), render: (row: any) => <Badge status={row.status} /> },
                    {
                        key: 'actions',
                        title: t('إجراءات'),
                        render: (row: any) => {
                            const canPostDraft = row.status === 'draft' && can('purchases.post');
                            const canPosted = row.status === 'posted' && can('purchases.post');
                            if (!canPostDraft && !canPosted) return null;
                            return (
                            <div className="flex gap-2">
                                {canPostDraft && (
                                    <button className="btn-secondary" onClick={() => post.mutate(row.id)}>
                                        {t('ترحيل')}
                                    </button>
                                )}
                                {canPosted && (
                                    <>
                                        <button className="btn-secondary" onClick={() => setPayFor(row)}>
                                            {t('سداد')}
                                        </button>
                                        <button className="btn-secondary" onClick={() => cancel.mutate(row.id)}>
                                            {t('إلغاء')}
                                        </button>
                                    </>
                                )}
                            </div>
                            );
                        },
                    },
                ]}
            />

            <Modal open={open} title={t('فاتورة شراء جديدة')} onClose={() => setOpen(false)}>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        create.mutate({
                            ...form,
                            items: form.items.map((line: any) => ({
                                productId: line.productId,
                                quantity: Number(line.quantity),
                                unitCost: Number(line.unitCost),
                                taxRate: Number(line.taxRate),
                            })),
                        });
                    }}
                >
                    <div className="grid gap-4 md:grid-cols-2">
                        <div>
                            <label className="label">{t('المورد')}</label>
                            <select className="input" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} required>
                                <option value="">{t('اختر المورد')}</option>
                                {(suppliers.data?.items || suppliers.data || []).map((s: any) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="label">{t('التاريخ')}</label>
                            <input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                        </div>
                        <div>
                            <label className="label">{t('مرجع المورد')}</label>
                            <input className="input" value={form.supplierRef} onChange={(e) => setForm({ ...form, supplierRef: e.target.value })} />
                        </div>
                        <div>
                            <label className="label">{t('ملاحظات')}</label>
                            <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                        </div>
                    </div>

                    <div className="mt-5 space-y-3">
                        {form.items.map((line: any, index: number) => (
                            <div key={index} className="grid gap-2 md:grid-cols-12">
                                <div className="md:col-span-5">
                                    <select className="input" value={line.productId} onChange={(e) => updateLine(index, { productId: e.target.value })} required>
                                        <option value="">{t('اختر الصنف')}</option>
                                        {(products.data?.items || products.data || []).map((p: any) => (
                                            <option key={p.id} value={p.id}>
                                                {p.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="md:col-span-2">
                                    <input className="input" type="number" step="0.001" value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} />
                                </div>
                                <div className="md:col-span-2">
                                    <input className="input" type="number" step="0.01" value={line.unitCost} onChange={(e) => updateLine(index, { unitCost: e.target.value })} />
                                </div>
                                <div className="md:col-span-2">
                                    <input className="input" type="number" step="0.01" value={line.taxRate} onChange={(e) => updateLine(index, { taxRate: e.target.value })} />
                                </div>
                                <div className="md:col-span-1 flex items-center">
                                    <button
                                        type="button"
                                        className="text-red-600"
                                        onClick={() => setForm({ ...form, items: form.items.filter((_: any, i: number) => i !== index) })}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                        <button type="button" className="btn-secondary" onClick={() => setForm({ ...form, items: [...form.items, { ...blankLine }] })}>
                            <Plus className="h-4 w-4" /> {t('سطر')}
                        </button>
                    </div>

                    <div className="mt-5 flex justify-end">
                        <button className="btn-primary" disabled={create.isPending}>
                            {t('حفظ المسودة')}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal open={!!payFor} title={`${t('سداد للمورد')} ${payFor?.number || ''}`} onClose={() => setPayFor(null)}>
                <form
                    className="grid gap-4 md:grid-cols-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        pay.mutate({ purchaseId: payFor.id, amount: Number(payAmount), date: today(), paymentMethod: payMethod });
                    }}
                >
                    <div>
                        <label className="label">{t('المبلغ')}</label>
                        <input className="input" type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
                    </div>
                    <div>
                        <label className="label">{t('طريقة الدفع')}</label>
                        <select className="input" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                            <option value="cash">{t('نقدي')}</option>
                            <option value="bank">{t('بنك')}</option>
                            <option value="cheque">{t('شيك')}</option>
                        </select>
                    </div>
                    <button className="btn-primary md:col-span-2" disabled={pay.isPending}>
                        {t('تسجيل الدفعة')}
                    </button>
                </form>
            </Modal>
        </>
    );
}
