import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';

const empty = { name: '', phone: '', email: '', taxNumber: '', address: '' };

export default function Suppliers() {
    const { t } = useI18n();
    const { can } = useAuth();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState<any>(empty);

    const query = useQuery({ queryKey: ['suppliers'], queryFn: () => api.get('/suppliers', { params: { limit: 200 } }) });

    const create = useMutation({
        mutationFn: (body: any) => api.post('/suppliers', body),
        onSuccess: () => {
            toast.success(t('تم إضافة المورد'));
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
                title={t('الموردون')}
                description={t('بيانات الموردين المستخدمة في فواتير الشراء')}
                action={
                    can('suppliers.write') && (
                        <button className="btn-primary" onClick={() => setOpen(true)}>
                            <Plus className="h-4 w-4" /> {t('مورد جديد')}
                        </button>
                    )
                }
            />

            <DataTable
                rows={rows}
                columns={[
                    { key: 'code', title: t('الكود') },
                    { key: 'name', title: t('الاسم') },
                    { key: 'phone', title: t('الهاتف') },
                    { key: 'email', title: t('البريد') },
                    { key: 'taxNumber', title: t('الرقم الضريبي') },
                ]}
            />

            <Modal open={open} title={t('مورد جديد')} onClose={() => setOpen(false)}>
                <form
                    className="grid gap-4 md:grid-cols-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        create.mutate(form);
                    }}
                >
                    {[
                        ['name', t('الاسم')],
                        ['phone', t('الهاتف')],
                        ['email', t('البريد الإلكتروني')],
                        ['taxNumber', t('الرقم الضريبي')],
                        ['address', t('العنوان')],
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
                        {t('حفظ')}
                    </button>
                </form>
            </Modal>
        </>
    );
}
