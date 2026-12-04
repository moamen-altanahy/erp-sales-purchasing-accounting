import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';

import { date } from '../lib/format';

export default function Users() {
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
             toast.success('تم إنشاء المستخدم');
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

            title="المستخدمون"
            description="المستخدمون وحالات حساباتهم"
            action={
                 <button className="btn-primary" onClick={() => setOpen(true)}>
                      <Plus className="h-4 w-4" />
                      مستخدم جديد

                 </button>
            }
          />

          <DataTable

            rows={users.data || []}
            columns={[
                 { key: 'fullName', title: 'الاسم' },
                 { key: 'email', title: 'البريد' },

                 { key: 'roleName', title: 'الدور' },
                 {
                      key: 'isActive',
                      title: 'الحالة',

                      render: (row: any) => (row.isActive ? 'نشط' : 'موقوف')
                 },
                 {
                      key: 'lastLoginAt',
                      title: 'آخر دخول',
                      render: (row: any) => date(row.lastLoginAt),
                 },

            ]}
          />

          <Modal open={open} title="إضافة مستخدم" onClose={() => setOpen(false)}>

            <form onSubmit={submit} className="space-y-4">
                 <div>
                      <label className="label">الاسم</label>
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

   <label className="label">البريد</label>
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
   <label className="label">كلمة المرور</label>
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
   <label className="label">الدور</label>

   <select
        className="input"
        value={form.roleId}
        onChange={(event) =>

            setForm({ ...form, roleId: event.target.value })
        }
        required
   >

        <option value="">اختر الدور</option>

                           {(roles.data || []).map((role: any) => (
                               <option key={role.id} value={role.id}>
                                   {role.name}
                               </option>

                           ))}
                       </select>
                    </div>
                    <button className="btn-primary w-full" disabled={create.isPending}>

                       حفظ
                    </button>
                </form>
            </Modal>

         </>
    );
}
