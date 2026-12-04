import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';

export default function Customers() {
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
             toast.success('تم إنشاء العميل');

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
            title="العملاء"
            action={
                 <button className="btn-primary" onClick={() => setOpen(true)}>

                      <Plus className="h-4 w-4" />
                      عميل جديد
                 </button>
            }
          />

          <div className="mb-4 flex max-w-md items-center rounded-lg border bg-white px-3">
            <Search className="h-4 w-4 text-slate-400" />
            <input
                 className="w-full px-3 py-2 outline-none"
                 placeholder="ابحث باسم العميل"

                 value={q}
                 onChange={(event) => setQ(event.target.value)}
            />
          </div>

          <DataTable
            rows={query.data?.items || []}
            columns={[

                 { key: 'code', title: 'الكود' },
                 { key: 'name', title: 'الاسم' },
                 { key: 'phone', title: 'الهاتف' },
                 { key: 'email', title: 'البريد' },
                 {
                      key: 'creditLimit',
                      title: 'حد الائتمان',

                      render: (row: any) => money(row.creditLimit),
                 },
            ]}
          />

          <Modal open={open} title="إضافة عميل" onClose={() => setOpen(false)}>
            <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">

                    {[
                         ['name', 'اسم العميل'],

                         ['phone', 'الهاتف'],
                         ['email', 'البريد'],
                         ['address', 'العنوان'],
                         ['taxNumber', 'الرقم الضريبي'],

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
                         <label className="label">حد الائتمان</label>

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
                    <button className="btn-primary md:col-span-2">حفظ</button>

                </form>
            </Modal>
         </>
    );
}
