import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { money, number } from '../lib/format';
import { DataTable } from '../components/DataTable';

import { Loading, Modal, PageHeader } from '../components/ui';

export default function Products() {
    const queryClient = useQueryClient();

    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        name: '',
        category: '',
        unit: 'قطعة',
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
             toast.success('تم إنشاء الصنف');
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
            title="الأصناف"
            description="الأسعار والتكلفة والمخزون"
            action={

                <button className="btn-primary" onClick={() => setOpen(true)}>
                     <Plus className="h-4 w-4" />
                     صنف جديد
                </button>

            }
          />

          <DataTable
            rows={query.data?.items || []}

            columns={[
                { key: 'sku', title: 'SKU' },
                { key: 'name', title: 'الصنف' },
                { key: 'category', title: 'التصنيف' },
                {
                     key: 'price',

                     title: 'سعر البيع',
                     render: (row: any) => money(row.price),
                },
                {

                     key: 'cost',
                     title: 'التكلفة',
                     render: (row: any) => money(row.cost),
                },
                {

                     key: 'stockQty',
                     title: 'الرصيد',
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

<Modal open={open} title="إضافة صنف" onClose={() => setOpen(false)}>
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">

         {[
              ['name', 'اسم الصنف', 'text'],
              ['category', 'التصنيف', 'text'],
              ['unit', 'الوحدة', 'text'],

              ['price', 'سعر البيع', 'number'],
              ['cost', 'التكلفة', 'number'],
              ['stockQty', 'رصيد البداية', 'number'],
              ['reorderLevel', 'حد إعادة الطلب', 'number'],
              ['taxRate', 'الضريبة %', 'number'],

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
         <button className="btn-primary md:col-span-2">حفظ</button>
    </form>

</Modal>
        </>
    );
}
