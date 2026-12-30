import { FormEvent, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';

import { date } from '../lib/format';

export default function Users() {
    const { t } = useI18n();
    const queryClient = useQueryClient();

    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        fullName: '',
        email: '',

        password: '',
        phone: '',
        roleId: '',
    });

    const users = useQuery({
        queryKey: ['users'],
        queryFn: () => api.get('/users'),
    });
    const roles = useQuery({
        queryKey: ['roles'],

        queryFn: () => api.get('/roles'),
    });

    const create = useMutation({

        mutationFn: () => api.post('/users', form),
        onSuccess: () => {
             toast.success(t('تم إنشاء المستخدم'));
             setOpen(false);

             queryClient.invalidateQueries({ queryKey: ['users'] });
        },
        onError: (error: Error) => toast.error(error.message),
    });

    if (users.isLoading || roles.isLoading) return <Loading />;

const submit = (event: FormEvent) => {
     event.preventDefault();
     create.mutate();
};

return (
     <>
          <PageHeader

            title={t('المستخدمون')}
            description={t('المستخدمون وحالات حساباتهم')}
            action={
                 <button className="btn-primary" onClick={() => setOpen(true)}>
                      <Plus className="h-4 w-4" />
                      {t('مستخدم جديد')}

                 </button>
            }
          />

          <DataTable

            rows={users.data || []}
            columns={[
                 { key: 'fullName', title: t('الاسم') },
                 { key: 'email', title: t('البريد') },

                 { key: 'roleName', title: t('الدور') },
                 {
                      key: 'isActive',
                      title: t('الحالة'),

                      render: (row: any) => (row.isActive ? t('نشط') : t('موقوف'))
                 },
                 {
                      key: 'lastLoginAt',
                      title: t('آخر دخول'),
                      render: (row: any) => date(row.lastLoginAt),
                 },

            ]}
          />

          <Modal open={open} title={t('إضافة مستخدم')} onClose={() => setOpen(false)}>

            <form onSubmit={submit} className="space-y-4">
                 <div>
                      <label className="label">{t('الاسم')}</label>
                      <input

                        className="input"

        value={form.fullName}
        onChange={(event) =>
            setForm({ ...form, fullName: event.target.value })
        }

        required
   />
</div>
<div>

   <label className="label">{t('البريد')}</label>
   <input
        className="input"
        type="email"
        value={form.email}
        onChange={(event) =>

            setForm({ ...form, email: event.target.value })
        }
        required
   />
</div>

<div>
   <label className="label">{t('كلمة المرور')}</label>
   <input
        className="input"

        type="password"
        value={form.password}
        onChange={(event) =>
            setForm({ ...form, password: event.target.value })

        }
        minLength={6}
        required
   />
</div>
<div>
   <label className="label">{t('الدور')}</label>

   <select
        className="input"
        value={form.roleId}
        onChange={(event) =>

            setForm({ ...form, roleId: event.target.value })
        }
        required
   >

        <option value="">{t('اختر الدور')}</option>

                           {(roles.data || []).map((role: any) => (
                               <option key={role.id} value={role.id}>
                                   {role.name}
                               </option>

                           ))}
                       </select>
                    </div>
                    <button className="btn-primary w-full" disabled={create.isPending}>

                       {t('حفظ')}
                    </button>
                </form>
            </Modal>

         </>
    );
}
