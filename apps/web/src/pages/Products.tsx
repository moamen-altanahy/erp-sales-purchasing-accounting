import { FormEvent, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { money, number } from '../lib/format';
import { DataTable } from '../components/DataTable';

import { Loading, Modal, PageHeader } from '../components/ui';

export default function Products() {
    const { t } = useI18n();
    const queryClient = useQueryClient();

    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        name: '',
        category: '',
        unit: t('قطعة'),
        price: 0,
        cost: 0,
        stockQty: 0,
        reorderLevel: 0,
        taxRate: 14,

    });

    const query = useQuery({
        queryKey: ['products'],
        queryFn: () => api.get('/products', { params: { limit: 100 } }),

    });

    const create = useMutation({
        mutationFn: () => api.post('/products', form),

        onSuccess: () => {
             toast.success(t('تم إنشاء الصنف'));
             setOpen(false);
             queryClient.invalidateQueries({ queryKey: ['products'] });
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
            title={t('الأصناف')}
            description={t('الأسعار والتكلفة والمخزون')}
            action={

                <button className="btn-primary" onClick={() => setOpen(true)}>
                     <Plus className="h-4 w-4" />
                     {t('صنف جديد')}
                </button>

            }
          />

          <DataTable
            rows={query.data?.items || []}

            columns={[
                { key: 'sku', title: 'SKU' },
                { key: 'name', title: t('الصنف') },
                { key: 'category', title: t('التصنيف') },
                {
                     key: 'price',

                     title: t('سعر البيع'),
                     render: (row: any) => money(row.price),
                },
                {

                     key: 'cost',
                     title: t('التكلفة'),
                     render: (row: any) => money(row.cost),
                },
                {

                     key: 'stockQty',
                     title: t('الرصيد'),
                     render: (row: any) => (
                       <span

                           className={
                               Number(row.stockQty) <= Number(row.reorderLevel)
                                   ? 'font-bold text-red-600'
                                   : ''
                           }

                   >
                       {number(row.stockQty, 3)} {row.unit}
                   </span>
              ),

         },
    ]}
/>

<Modal open={open} title={t('إضافة صنف')} onClose={() => setOpen(false)}>
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">

         {[
              ['name', t('اسم الصنف'), 'text'],
              ['category', t('التصنيف'), 'text'],
              ['unit', t('الوحدة'), 'text'],

              ['price', t('سعر البيع'), 'number'],
              ['cost', t('التكلفة'), 'number'],
              ['stockQty', t('رصيد البداية'), 'number'],
              ['reorderLevel', t('حد إعادة الطلب'), 'number'],
              ['taxRate', t('الضريبة %'), 'number'],

         ].map(([key, label, type]) => (
              <div key={key}>
                   <label className="label">{label}</label>
                   <input

                       className="input"
                       type={type}
                       step={type === 'number' ? '0.01' : undefined}
                       value={(form as any)[key]}
                       onChange={(event) =>
                           setForm({

                                ...form,
                                [key]:
                                  type === 'number'
                                   ? Number(event.target.value)
                                   : event.target.value,

                           })
                       }
                       required={key === 'name' || key === 'price'}
                   />

              </div>
         ))}
         <button className="btn-primary md:col-span-2">{t('حفظ')}</button>
    </form>

</Modal>
        </>
    );
}
