import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';

export default function Companies() {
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
             toast.success('تم إنشاء الشركة');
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

            title="الشركات"
            description="إدارة الشركات داخل النظام"
            action={
                 <button className="btn-primary" onClick={() => setOpen(true)}>

                      <Plus className="h-4 w-4" />
                      شركة جديدة
                 </button>
            }

          />

          <DataTable
            rows={query.data || []}
            columns={[
                 { key: 'name', title: 'اسم الشركة' },
                 { key: 'taxNumber', title: 'الرقم الضريبي' },

                 { key: 'phone', title: 'الهاتف' },
                 { key: 'currency', title: 'العملة' },
                 {
                      key: 'isActive',

                      title: 'الحالة',
                      render: (row: any) => (row.isActive ? 'نشطة' : 'موقوفة')
                 },
            ]}

          />

          <Modal open={open} title="إضافة شركة" onClose={() => setOpen(false)}>
            <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
                 {[

                      ['name', 'اسم الشركة'],
                      ['legalName', 'الاسم القانوني'],
                      ['taxNumber', 'الرقم الضريبي'],
                      ['phone', 'الهاتف'],
                      ['email', 'البريد'],
                      ['address', 'العنوان'],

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
                       <label className="label">العملة</label>
                       <input
                            className="input"

                            value={form.currency}
                            onChange={(event) =>
                                setForm({ ...form, currency: event.target.value })
                            }
                       />

                    </div>
                    <div>
                       <label className="label">الضريبة %</label>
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
                       حفظ
                    </button>

                </form>
            </Modal>
         </>
    );

}
