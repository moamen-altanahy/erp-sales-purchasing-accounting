import { FormEvent, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';

export default function Companies() {
    const { t } = useI18n();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        name: '',
        legalName: '',
        taxNumber: '',
        phone: '',
        email: '',

        address: '',
        currency: 'EGP',
        taxRate: 14,
    });

    const query = useQuery({
        queryKey: ['companies'],
        queryFn: () => api.get('/companies'),
    });

    const create = useMutation({
        mutationFn: () => api.post('/companies', form),
        onSuccess: () => {
             toast.success(t('تم إنشاء الشركة'));
             setOpen(false);

             queryClient.invalidateQueries({ queryKey: ['companies'] });
        },
        onError: (error: Error) => toast.error(error.message),
    });

    if (query.isLoading) return <Loading />;

    const submit = (event: FormEvent) => {
        event.preventDefault();

     create.mutate();
};

return (
     <>
          <PageHeader

            title={t('الشركات')}
            description={t('إدارة الشركات داخل النظام')}
            action={
                 <button className="btn-primary" onClick={() => setOpen(true)}>

                      <Plus className="h-4 w-4" />
                      {t('شركة جديدة')}
                 </button>
            }

          />

          <DataTable
            rows={query.data || []}
            columns={[
                 { key: 'name', title: t('اسم الشركة') },
                 { key: 'taxNumber', title: t('الرقم الضريبي') },

                 { key: 'phone', title: t('الهاتف') },
                 { key: 'currency', title: t('العملة') },
                 {
                      key: 'isActive',

                      title: t('الحالة'),
                      render: (row: any) => (row.isActive ? t('نشطة') : t('موقوفة'))
                 },
            ]}

          />

          <Modal open={open} title={t('إضافة شركة')} onClose={() => setOpen(false)}>
            <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
                 {[

                      ['name', t('اسم الشركة')],
                      ['legalName', t('الاسم القانوني')],
                      ['taxNumber', t('الرقم الضريبي')],
                      ['phone', t('الهاتف')],
                      ['email', t('البريد')],
                      ['address', t('العنوان')],

                 ].map(([key, label]) => (
                      <div key={key}>
                        <label className="label">{label}</label>

                            <input
                                className="input"
                                value={(form as any)[key]}
                                onChange={(event) =>
                                    setForm({ ...form, [key]: event.target.value })
                                }

                                required={key === 'name'}
                            />
                       </div>
                    ))}

                    <div>
                       <label className="label">{t('العملة')}</label>
                       <input
                            className="input"

                            value={form.currency}
                            onChange={(event) =>
                                setForm({ ...form, currency: event.target.value })
                            }
                       />

                    </div>
                    <div>
                       <label className="label">{t('الضريبة %')}</label>
                       <input
                            className="input"
                            type="number"

                            value={form.taxRate}
                            onChange={(event) =>
                                setForm({ ...form, taxRate: Number(event.target.value) })
                            }

                       />
                    </div>
                    <button className="btn-primary md:col-span-2" disabled={create.isPending}>
                       {t('حفظ')}
                    </button>

                </form>
            </Modal>
         </>
    );

}
