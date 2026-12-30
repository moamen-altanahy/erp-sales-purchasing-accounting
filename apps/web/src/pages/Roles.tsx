import { FormEvent, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '../lib/api';
import { Loading, Modal, PageHeader } from '../components/ui';

export default function Roles() {
    const { t } = useI18n();
    const queryClient = useQueryClient();

    const [open, setOpen] = useState(false);
    const [name, setName] = useState('');
    const [selected, setSelected] = useState<string[]>([]);

    const roles = useQuery({
        queryKey: ['roles'],
        queryFn: () => api.get('/roles'),
    });
    const permissions = useQuery({
        queryKey: ['permissions'],

        queryFn: () => api.get('/permissions'),
    });

    const create = useMutation({
        mutationFn: () =>

             api.post('/roles', { name, permissions: selected }),
        onSuccess: () => {
             toast.success(t('تم إنشاء الدور'));
             setOpen(false);

             setName('');
             setSelected([]);
             queryClient.invalidateQueries({ queryKey: ['roles'] });
        },

        onError: (error: Error) => toast.error(error.message),
    });

    if (roles.isLoading || permissions.isLoading) return <Loading />;

    const toggle = (permission: string) => {
        setSelected((current) =>

             current.includes(permission)
                ? current.filter((item) => item !== permission)

            : [...current, permission],
     );

};

const submit = (event: FormEvent) => {
     event.preventDefault();
     create.mutate();
};

return (
     <>
          <PageHeader

            title={t('الأدوار والصلاحيات')}
            action={
                <button className="btn-primary" onClick={() => setOpen(true)}>
                   <Plus className="h-4 w-4" />

                   {t('دور جديد')}
                </button>
            }
          />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(roles.data || []).map((role: any) => (
                <div className="card" key={role.id}>
                   <div className="flex items-center justify-between">
                       <h2 className="font-bold">{role.name}</h2>
                       {role.isSystem && (

                           <span className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-700">
                               {t('نظام')}
                           </span>
                       )}

                   </div>
                   <p className="mt-2 text-sm text-slate-500">
                       {role.permissions?.length || 0} {t('صالحية')}
                   </p>
                   <div className="mt-4 flex flex-wrap gap-1">

                       {(role.permissions || []).slice(0, 8).map((permission: string) => (
                           <span
                               key={permission}
                               className="rounded bg-slate-100 px-2 py-1 text-xs"

                           >
                               {permission}
                           </span>

                           ))}
                         </div>

                    </div>
                ))}
            </div>

            <Modal open={open} title={t('إنشاء دور')} onClose={() => setOpen(false)}>
                <form onSubmit={submit}>
                    <label className="label">{t('اسم الدور')}</label>
                    <input
                         className="input mb-5"
                         value={name}

                         onChange={(event) => setName(event.target.value)}
                         required
                    />
                    <div className="grid max-h-80 gap-2 overflow-y-auto md:grid-cols-2">

                         {(permissions.data || []).map((permission: string) => (
                           <label
                               key={permission}
                               className="flex items-center gap-2 rounded-lg border p-3 text-sm"
                           >

                               <input
                                    type="checkbox"
                                    checked={selected.includes(permission)}
                                    onChange={() => toggle(permission)}
                               />
                               {permission}

                           </label>
                         ))}
                    </div>
                    <button className="btn-primary mt-5 w-full">{t('حفظ')}</button>

                </form>
            </Modal>
         </>
    );
}
