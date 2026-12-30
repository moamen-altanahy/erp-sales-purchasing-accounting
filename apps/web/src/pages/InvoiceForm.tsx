import { FormEvent, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, Minus, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { toast } from 'sonner';
import { api } from '../lib/api';
import { money, today } from '../lib/format';
import { Loading, PageHeader } from '../components/ui';
import { useI18n } from '../lib/i18n';

interface Line {
    productId: string;
    quantity: number;
    unitPrice: number;

    discountAmount: number;
    taxRate: number;
}

export default function InvoiceForm() {
    const { t } = useI18n();
    const navigate = useNavigate();
    const [customerId, setCustomerId] = useState('');
    const [date, setDate] = useState(today());
    const [dueDate, setDueDate] = useState(today());
    const [notes, setNotes] = useState('');
    const [discount, setDiscount] = useState(0);

    const [lines, setLines] = useState<Line[]>([
        {
             productId: '',
             quantity: 1,

             unitPrice: 0,
             discountAmount: 0,
             taxRate: 14,
        },

    ]);

    const customers = useQuery({
        queryKey: ['customers-select'],

        queryFn: () => api.get('/customers', { params: { limit: 100 } }),
    });
    const products = useQuery({
        queryKey: ['products-select'],
        queryFn: () => api.get('/products', { params: { limit: 100 } }),

});

const create = useMutation({
    mutationFn: () =>
         api.post('/invoices', {
            customerId,

            date,
            dueDate,
            notes,
            discount,
            items: lines,
         }),

    onSuccess: () => {
         toast.success(t('تم حفظ الفاتورة كمسودة'));
         navigate('/invoices');
    },

    onError: (error: Error) => toast.error(error.message),
});

const totals = useMemo(() => {
    let subtotal = 0;

    let lineDiscount = 0;
    let tax = 0;
    for (const line of lines) {
         const gross = Number(line.quantity) * Number(line.unitPrice);

         const taxable = Math.max(gross - Number(line.discountAmount || 0), 0);
         subtotal += gross;
         lineDiscount += Number(line.discountAmount || 0);
         tax += taxable * (Number(line.taxRate || 0) / 100);
    }
    return {

         subtotal,
         discount: lineDiscount + Number(discount || 0),
         tax,
         total: subtotal - lineDiscount - Number(discount || 0) + tax,
    };

}, [lines, discount]);

if (customers.isLoading || products.isLoading) return <Loading />;

const changeLine = (index: number, key: keyof Line, value: any) => {
    setLines((current) =>
         current.map((line, i) => {

            if (i !== index) return line;
            const updated = { ...line, [key]: value };

            if (key === 'productId') {
                const product = products.data?.items?.find(
                     (item: any) => item.id === value,
                );

                if (product) {
                     updated.unitPrice = Number(product.price);
                     updated.taxRate = Number(product.taxRate);
                }

            }
            return updated;
          }),
     );
};

const submit = (event: FormEvent) => {
     event.preventDefault();
     create.mutate();
};

return (
     <>
          <PageHeader
            title={t('فاتورة مبيعات جديدة')}

            description={t('ُتحفظ كمسودة ثم ُترّحل من شاشة الفواتير')}
          />

          <form onSubmit={submit}>
            <div className="card grid gap-4 md:grid-cols-4">
                <div className="md:col-span-2">

                     <label className="label">{t('العميل')}</label>
                     <select
                         className="input"
                         value={customerId}
                         onChange={(event) => setCustomerId(event.target.value)}

                         required
                     >
                         <option value="">{t('اختر العميل')}</option>
                         {(customers.data?.items || []).map((customer: any) => (

                           <option key={customer.id} value={customer.id}>
                               {customer.code} - {customer.name}
                           </option>

            ))}
       </select>

    </div>
    <div>
       <label className="label">{t('التاريخ')}</label>
       <input

            className="input"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}

            required
       />
    </div>
    <div>
       <label className="label">{t('تاريخ الاستحقاق')}</label>
       <input

            className="input"
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
       />

    </div>
</div>

<div className="table-wrap mt-5">

    <table className="table">
       <thead>
            <tr>
               <th>{t('الصنف')}</th>

               <th>{t('الكمية')}</th>
               <th>{t('السعر')}</th>
               <th>{t('الخصم')}</th>
               <th>{t('الضريبة %')}</th>
               <th>{t('الإجمالي')}</th>
               <th />
            </tr>

       </thead>
       <tbody>
            {lines.map((line, index) => {
               const gross = line.quantity * line.unitPrice;

               const total =
                   (gross - line.discountAmount) *
                   (1 + line.taxRate / 100);

return (
    <tr key={index}>

        <td>
             <select
                 className="input min-w-52"
                 value={line.productId}

                 onChange={(event) =>
                      changeLine(index, 'productId', event.target.value)
                 }
                 required

             >
                 <option value="">{t('اختر الصنف')}</option>
                 {(products.data?.items || []).map((product: any) => (
                      <option key={product.id} value={product.id}>

                          {product.name} - {t('متاح')} {product.stockQty}
                      </option>
                 ))}
             </select>
        </td>
        {[
             ['quantity', '0.001'],

             ['unitPrice', '0.01'],
             ['discountAmount', '0.01'],
             ['taxRate', '0.01'],
        ].map(([key, step]) => (

             <td key={key}>
                 <input
                      className="input w-24"
                      type="number"

                      min="0"
                      step={step}
                      value={(line as any)[key]}
                      onChange={(event) =>
                          changeLine(

                              index,
                              key as keyof Line,
                              Number(event.target.value),
                          )
                      }
                 />

             </td>
        ))}
        <td>{money(total)}</td>

                       <td>
                           <button
                               type="button"
                               className="rounded p-2 text-red-600 hover:bg-red-50"
                               disabled={lines.length === 1}
                               onClick={() =>

                                     setLines(lines.filter((_, i) => i !== index))
                               }
                           >
                               <Minus className="h-4 w-4" />

                           </button>
                       </td>
                    </tr>
               );

            })}
        </tbody>
    </table>
    <button
        type="button"

        className="btn-secondary m-4"
        onClick={() =>
            setLines([
               ...lines,
               {
                    productId: '',

                    quantity: 1,
                    unitPrice: 0,
                    discountAmount: 0,
                    taxRate: 14,

               },
            ])
        }
    >
        <Plus className="h-4 w-4" />

        {t('إضافة بند')}
    </button>
</div>

<div className="mt-5 grid gap-5 md:grid-cols-2">
    <div className="card">
        <label className="label">{t('ملاحظات')}</label>
        <textarea
            className="input min-h-28"

             value={notes}
             onChange={(event) => setNotes(event.target.value)}
        />
    </div>

    <div className="card space-y-3">
        <div className="flex justify-between">
             <span>{t('الإجمالي قبل الخصم')}</span>
             <strong>{money(totals.subtotal)}</strong>
        </div>
        <div>

             <label className="label">{t('خصم إضافي')}</label>
             <input
               className="input"
               type="number"

               min="0"
               step="0.01"
               value={discount}
               onChange={(event) => setDiscount(Number(event.target.value))}
             />

        </div>
        <div className="flex justify-between">
             <span>{t('إجمالي الخصم')}</span>
             <strong>{money(totals.discount)}</strong>

        </div>
        <div className="flex justify-between">
             <span>{t('الضريبة التقديرية')}</span>
             <strong>{money(totals.tax)}</strong>
        </div>
        <div className="flex justify-between border-t pt-3 text-lg">

             <span>{t('الصافي')}</span>
             <strong>{money(totals.total)}</strong>
        </div>
    </div>
</div>

<div className="mt-5 flex justify-end gap-3">
    <button
        type="button"

        className="btn-secondary"
        onClick={() => navigate('/invoices')}
    >
        {t('إلغاء')}
    </button>

    <button className="btn-primary" disabled={create.isPending}>
        {create.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {t('حفظ المسودة')}
    </button>
</div>
</form>
        </>
    );
}
