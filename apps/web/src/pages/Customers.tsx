import { FormEvent, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';

export default function Customers() {
    const { t } = useI18n();
    const queryClient = useQueryClient();
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(false);

    const [form, setForm] = useState({
        name: '',
        phone: '',
        email: '',

        address: '',
        taxNumber: '',
        creditLimit: 0,
    });

    const query = useQuery({
        queryKey: ['customers', q],
        queryFn: () =>
             api.get('/customers', { params: { q, limit: 100 } }),
    });

    const create = useMutation({
        mutationFn: () => api.post('/customers', form),
        onSuccess: () => {
             toast.success(t('تم إنشاء العميل'));

             setOpen(false);
             queryClient.invalidateQueries({ queryKey: ['customers'] });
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
            title={t('العملاء')}
            action={
                 <button className="btn-primary" onClick={() => setOpen(true)}>

                      <Plus className="h-4 w-4" />
                      {t('عميل جديد')}
                 </button>
            }
          />

          <div className="mb-4 flex max-w-md items-center rounded-lg border bg-white px-3">
            <Search className="h-4 w-4 text-slate-400" />
            <input
                 className="w-full px-3 py-2 outline-none"
                 placeholder={t('ابحث باسم العميل')}

                 value={q}
                 onChange={(event) => setQ(event.target.value)}
            />
          </div>

          <DataTable
            rows={query.data?.items || []}
            columns={[

                 { key: 'code', title: t('الكود') },
                 { key: 'name', title: t('الاسم') },
                 { key: 'phone', title: t('الهاتف') },
                 { key: 'email', title: t('البريد') },
                 {
                      key: 'creditLimit',
                      title: t('حد الائتمان'),

                      render: (row: any) => money(row.creditLimit),
                 },
            ]}
          />

          <Modal open={open} title={t('إضافة عميل')} onClose={() => setOpen(false)}>
            <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">

                    {[
                         ['name', t('اسم العميل')],

                         ['phone', t('الهاتف')],
                         ['email', t('البريد')],
                         ['address', t('العنوان')],
                         ['taxNumber', t('الرقم الضريبي')],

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
                         <label className="label">{t('حد الائتمان')}</label>

                         <input
                              className="input"
                              type="number"
                              value={form.creditLimit}

                              onChange={(event) =>
                                  setForm({
                                       ...form,
                                       creditLimit: Number(event.target.value),

                                  })
                              }
                         />
                    </div>
                    <button className="btn-primary md:col-span-2">{t('حفظ')}</button>

                </form>
            </Modal>
         </>
    );
}
