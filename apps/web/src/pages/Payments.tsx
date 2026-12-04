import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '../lib/api';
import { money, today } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';

export default function Payments() {
    const queryClient = useQueryClient();

    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        invoiceId: '',
        date: today(),

        amount: 0,
        paymentMethod: 'cash',
        reference: '',
        notes: '',

    });

    const payments = useQuery({
        queryKey: ['payments'],
        queryFn: () => api.get('/payments'),

    });
    const invoices = useQuery({
        queryKey: ['open-invoices'],
        queryFn: () =>
             api.get('/invoices', { params: { limit: 100 } }),
    });

    const create = useMutation({
        mutationFn: () => api.post('/payments', form),
        onSuccess: () => {

             toast.success('تم تسجيل التحصيل والقيد المحاسبي');
             setOpen(false);
             queryClient.invalidateQueries({ queryKey: ['payments'] });
             queryClient.invalidateQueries({ queryKey: ['open-invoices'] });
        },

        onError: (error: Error) => toast.error(error.message),
    });

if (payments.isLoading || invoices.isLoading) return <Loading />;

const openInvoices = (invoices.data?.items || []).filter((invoice: any) =>

     ['posted', 'partially_paid'].includes(invoice.status),
);

const selectInvoice = (invoiceId: string) => {

     const invoice = openInvoices.find((item: any) => item.id === invoiceId);
     setForm({
          ...form,
          invoiceId,

          amount: invoice
            ? Number(invoice.total) - Number(invoice.paidAmount)
            : 0,
     });
};

const submit = (event: FormEvent) => {

     event.preventDefault();
     create.mutate();
};

return (
     <>
          <PageHeader
            title="التحصيالت"

            action={
                <button className="btn-primary" onClick={() => setOpen(true)}>
                    <Plus className="h-4 w-4" />
                    سند قبض

                </button>
            }
          />

          <DataTable
            rows={payments.data || []}
            columns={[

                { key: 'number', title: 'رقم السند' },
                {
                    key: 'invoice',
                    title: 'الفاتورة',

                    render: (row: any) => row.invoice?.number,

         },
         {
              key: 'customer',
              title: 'العميل',

              render: (row: any) => row.customer?.name,
         },
         { key: 'date', title: 'التاريخ' },
         {

              key: 'amount',
              title: 'المبلغ',
              render: (row: any) => money(row.amount),
         },

         { key: 'paymentMethod', title: 'الطريقة' },
         {
              key: 'status',
              title: 'الحالة',

              render: (row: any) => (row.isCancelled ? 'ملغي' : 'ساري')
         },
    ]}
/>

<Modal open={open} title="تسجيل سند قبض" onClose={() => setOpen(false)}>
    <form onSubmit={submit} className="space-y-4">

         <div>
              <label className="label">الفاتورة</label>
              <select
                  className="input"

                  value={form.invoiceId}
                  onChange={(event) => selectInvoice(event.target.value)}
                  required
              >

                  <option value="">اختر الفاتورة</option>
                  {openInvoices.map((invoice: any) => (
                   <option key={invoice.id} value={invoice.id}>
                        {invoice.number} - {invoice.customer?.name} - متبقي
                        {money(Number(invoice.total) - Number(invoice.paidAmount))}

                   </option>
                  ))}
              </select>
         </div>
         <div className="grid gap-4 md:grid-cols-2">
              <div>

                  <label className="label">التاريخ</label>

    <input
        className="input"

        type="date"
        value={form.date}
        onChange={(event) =>
            setForm({ ...form, date: event.target.value })
        }
        required

    />
</div>
<div>
    <label className="label">المبلغ</label>

    <input
        className="input"
        type="number"
        min="0.01"

        step="0.01"
        value={form.amount}
        onChange={(event) =>
            setForm({ ...form, amount: Number(event.target.value) })
        }
        required
    />

</div>
<div>
    <label className="label">طريقة الدفع</label>
    <select

        className="input"
        value={form.paymentMethod}
        onChange={(event) =>
            setForm({ ...form, paymentMethod: event.target.value })

        }
    >
        <option value="cash">نقدي</option>
        <option value="bank">تحويل بنكي</option>
        <option value="card">بطاقة</option>

        <option value="cheque">شيك</option>
    </select>
</div>
<div>
    <label className="label">المرجع</label>
    <input

        className="input"

                               value={form.reference}
                               onChange={(event) =>

                                   setForm({ ...form, reference: event.target.value })
                               }
                           />
                       </div>
                    </div>
                    <button className="btn-primary w-full">حفظ وترحيل</button>

                </form>
            </Modal>
         </>
    );

}
