import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';

const empty = { name: '', phone: '', email: '', taxNumber: '', address: '' };

export default function Suppliers() {
    const { can } = useAuth();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState<any>(empty);

    const query = useQuery({ queryKey: ['suppliers'], queryFn: () => api.get('/suppliers', { params: { limit: 200 } }) });

    const create = useMutation({
        mutationFn: (body: any) => api.post('/suppliers', body),
        onSuccess: () => {
            toast.success('تم إضافة المورد');
            setOpen(false);
            setForm(empty);
            queryClient.invalidateQueries({ queryKey: ['suppliers'] });
        },
        onError: (error: Error) => toast.error(error.message),
    });

    if (query.isLoading) return <Loading />;
    const rows = query.data?.items || query.data || [];

    return (
        <>
            <PageHeader
                title="الموردون"
                description="بيانات الموردين المستخدمة في فواتير الشراء"
                action={
                    can('suppliers.write') && (
                        <button className="btn-primary" onClick={() => setOpen(true)}>
                            <Plus className="h-4 w-4" /> مورد جديد
                        </button>
                    )
                }
            />

            <DataTable
                rows={rows}
                columns={[
                    { key: 'code', title: 'الكود' },
                    { key: 'name', title: 'الاسم' },
                    { key: 'phone', title: 'الهاتف' },
                    { key: 'email', title: 'البريد' },
                    { key: 'taxNumber', title: 'الرقم الضريبي' },
                ]}
            />

            <Modal open={open} title="مورد جديد" onClose={() => setOpen(false)}>
                <form
                    className="grid gap-4 md:grid-cols-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        create.mutate(form);
                    }}
                >
                    {[
                        ['name', 'الاسم'],
                        ['phone', 'الهاتف'],
                        ['email', 'البريد الإلكتروني'],
                        ['taxNumber', 'الرقم الضريبي'],
                        ['address', 'العنوان'],
                    ].map(([key, label]) => (
                        <div key={key} className={key === 'address' ? 'md:col-span-2' : ''}>
                            <label className="label">{label}</label>
                            <input
                                className="input"
                                value={form[key] || ''}
                                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                                required={key === 'name'}
                            />
                        </div>
                    ))}
                    <button className="btn-primary md:col-span-2" disabled={create.isPending}>
                        حفظ
                    </button>
                </form>
            </Modal>
        </>
    );
}
