import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';
import { money, number, today } from '../lib/format';
import { useAuth } from '../lib/auth';

const labels: Record<string, string> = {
    opening: 'رصيد افتتاحي',
    sale: 'بيع',
    sale_cancel: 'إلغاء بيع',
    sale_return: 'مرتجع بيع',
    purchase: 'شراء',
    purchase_cancel: 'إلغاء شراء',
    adjustment: 'تسوية جرد',
};

export default function Inventory() {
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
            toast.success('تم تسجيل تسوية الجرد');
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
                title="المخزون والحركات"
                description="كل حركة مخزون مسجلة، مع تقييم المخزون وتسوية الجرد"
                action={
                    can('products.write') && (
                        <button className="btn-primary" onClick={() => setOpen(true)}>
                            تسوية جرد
                        </button>
                    )
                }
            />

            <div className="mb-4 flex gap-2">
                <button className={tab === 'movements' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('movements')}>
                    حركات المخزون
                </button>
                <button className={tab === 'valuation' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('valuation')}>
                    تقييم المخزون
                </button>
            </div>

            {tab === 'movements' && (
                <DataTable
                    rows={movements.data || []}
                    columns={[
                        { key: 'date', title: 'التاريخ' },
                        { key: 'productName', title: 'الصنف' },
                        { key: 'type', title: 'النوع', render: (row: any) => labels[row.type] || row.type },
                        { key: 'quantity', title: 'الكمية', render: (row: any) => number(row.quantity, 3) },
                        { key: 'balanceAfter', title: 'الرصيد بعد', render: (row: any) => number(row.balanceAfter, 3) },
                        { key: 'note', title: 'المرجع' },
                    ]}
                />
            )}

            {tab === 'valuation' && (
                <>
                    <div className="card mb-4">
                        <div className="text-sm text-slate-500">إجمالي قيمة المخزون</div>
                        <div className="mt-2 text-xl font-bold">{money(valuation.data?.total || 0)}</div>
                    </div>
                    <DataTable
                        rows={valuation.data?.rows || []}
                        columns={[
                            { key: 'sku', title: 'SKU' },
                            { key: 'name', title: 'الصنف' },
                            { key: 'qty', title: 'الكمية', render: (row: any) => number(row.qty, 3) },
                            { key: 'cost', title: 'التكلفة', render: (row: any) => money(row.cost) },
                            { key: 'value', title: 'القيمة', render: (row: any) => money(row.value) },
                        ]}
                    />
                </>
            )}

            <Modal open={open} title="تسوية جرد" onClose={() => setOpen(false)}>
                <form
                    className="grid gap-4 md:grid-cols-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        adjust.mutate({ ...form, quantity: Number(form.quantity) });
                    }}
                >
                    <div className="md:col-span-2">
                        <label className="label">الصنف</label>
                        <select className="input" value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} required>
                            <option value="">اختر الصنف</option>
                            {(products.data?.items || products.data || []).map((p: any) => (
                                <option key={p.id} value={p.id}>
                                    {p.name} ({number(p.stockQty, 3)})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="label">الكمية (+ إضافة / - خصم)</label>
                        <input className="input" type="number" step="0.001" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
                    </div>
                    <div>
                        <label className="label">السبب</label>
                        <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                    </div>
                    <button className="btn-primary md:col-span-2" disabled={adjust.isPending}>
                        حفظ التسوية
                    </button>
                </form>
            </Modal>
        </>
    );
}
