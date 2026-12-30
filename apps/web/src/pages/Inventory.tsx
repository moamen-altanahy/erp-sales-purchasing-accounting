import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';
import { money, number, today } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';

const labelsFor = (t: (arabic: string) => string): Record<string, string> => ({
    opening: t('رصيد افتتاحي'),
    sale: t('بيع'),
    sale_cancel: t('إلغاء بيع'),
    sale_return: t('مرتجع بيع'),
    purchase: t('شراء'),
    purchase_cancel: t('إلغاء شراء'),
    adjustment: t('تسوية جرد'),
});

export default function Inventory() {
    const { t } = useI18n();
    const labels = labelsFor(t);
    const { can } = useAuth();
    const queryClient = useQueryClient();
    const [tab, setTab] = useState('movements');
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState<any>({ productId: '', quantity: 1, note: '', date: today() });

    const movements = useQuery({ queryKey: ['inventory', 'movements'], queryFn: () => api.get('/inventory/movements', { params: { limit: 200 } }) });
    const valuation = useQuery({ queryKey: ['inventory', 'valuation'], queryFn: () => api.get('/inventory/valuation') });
    const products = useQuery({ queryKey: ['products'], queryFn: () => api.get('/products', { params: { limit: 200 } }) });

    const adjust = useMutation({
        mutationFn: (body: any) => api.post('/inventory/adjust', body),
        onSuccess: () => {
            toast.success(t('تم تسجيل تسوية الجرد'));
            setOpen(false);
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
            queryClient.invalidateQueries({ queryKey: ['products'] });
        },
        onError: (error: Error) => toast.error(error.message),
    });

    if (movements.isLoading || valuation.isLoading) return <Loading />;

    return (
        <>
            <PageHeader
                title={t('المخزون والحركات')}
                description={t('كل حركة مخزون مسجلة، مع تقييم المخزون وتسوية الجرد')}
                action={
                    can('products.write') && (
                        <button className="btn-primary" onClick={() => setOpen(true)}>
                            {t('تسوية جرد')}
                        </button>
                    )
                }
            />

            <div className="mb-4 flex gap-2">
                <button className={tab === 'movements' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('movements')}>
                    {t('حركات المخزون')}
                </button>
                <button className={tab === 'valuation' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('valuation')}>
                    {t('تقييم المخزون')}
                </button>
            </div>

            {tab === 'movements' && (
                <DataTable
                    rows={movements.data || []}
                    columns={[
                        { key: 'date', title: t('التاريخ') },
                        { key: 'productName', title: t('الصنف') },
                        { key: 'type', title: t('النوع'), render: (row: any) => labels[row.type] || row.type },
                        { key: 'quantity', title: t('الكمية'), render: (row: any) => number(row.quantity, 3) },
                        { key: 'balanceAfter', title: t('الرصيد بعد'), render: (row: any) => number(row.balanceAfter, 3) },
                        { key: 'note', title: t('المرجع') },
                    ]}
                />
            )}

            {tab === 'valuation' && (
                <>
                    <div className="card mb-4">
                        <div className="text-sm text-slate-500">{t('إجمالي قيمة المخزون')}</div>
                        <div className="mt-2 text-xl font-bold">{money(valuation.data?.total || 0)}</div>
                    </div>
                    <DataTable
                        rows={valuation.data?.rows || []}
                        columns={[
                            { key: 'sku', title: 'SKU' },
                            { key: 'name', title: t('الصنف') },
                            { key: 'qty', title: t('الكمية'), render: (row: any) => number(row.qty, 3) },
                            { key: 'cost', title: t('التكلفة'), render: (row: any) => money(row.cost) },
                            { key: 'value', title: t('القيمة'), render: (row: any) => money(row.value) },
                        ]}
                    />
                </>
            )}

            <Modal open={open} title={t('تسوية جرد')} onClose={() => setOpen(false)}>
                <form
                    className="grid gap-4 md:grid-cols-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        adjust.mutate({ ...form, quantity: Number(form.quantity) });
                    }}
                >
                    <div className="md:col-span-2">
                        <label className="label">{t('الصنف')}</label>
                        <select className="input" value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} required>
                            <option value="">{t('اختر الصنف')}</option>
                            {(products.data?.items || products.data || []).map((p: any) => (
                                <option key={p.id} value={p.id}>
                                    {p.name} ({number(p.stockQty, 3)})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="label">{t('الكمية (+ إضافة / - خصم)')}</label>
                        <input className="input" type="number" step="0.001" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
                    </div>
                    <div>
                        <label className="label">{t('السبب')}</label>
                        <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                    </div>
                    <button className="btn-primary md:col-span-2" disabled={adjust.isPending}>
                        {t('حفظ التسوية')}
                    </button>
                </form>
            </Modal>
        </>
    );
}
