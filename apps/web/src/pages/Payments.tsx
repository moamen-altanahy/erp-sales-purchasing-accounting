import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '../lib/api';
import { money, today } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Loading, Modal, PageHeader } from '../components/ui';
import { useI18n } from '../lib/i18n';

export default function Payments() {
    const { t } = useI18n();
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

             toast.success(t('تم تسجيل التحصيل والقيد المحاسبي'));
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
            title={t('التحصيلات')}

            action={
                <button className="btn-primary" onClick={() => setOpen(true)}>
                    <Plus className="h-4 w-4" />
                    {t('سند قبض')}

                </button>
            }
          />

          <DataTable
            rows={payments.data || []}
            columns={[

                { key: 'number', title: t('رقم السند') },
                {
                    key: 'invoice',
                    title: t('الفاتورة'),

                    render: (row: any) => row.invoice?.number,

         },
         {
              key: 'customer',
              title: t('العميل'),

              render: (row: any) => row.customer?.name,
         },
         { key: 'date', title: t('التاريخ') },
         {

              key: 'amount',
              title: t('المبلغ'),
              render: (row: any) => money(row.amount),
         },

         { key: 'paymentMethod', title: t('الطريقة') },
         {
              key: 'status',
              title: t('الحالة'),

              render: (row: any) => (row.isCancelled ? t('ملغي') : t('ساري'))
         },
    ]}
/>

<Modal open={open} title={t('تسجيل سند قبض')} onClose={() => setOpen(false)}>
    <form onSubmit={submit} className="space-y-4">

         <div>
              <label className="label">{t('الفاتورة')}</label>
              <select
                  className="input"

                  value={form.invoiceId}
                  onChange={(event) => selectInvoice(event.target.value)}
                  required
              >

                  <option value="">{t('اختر الفاتورة')}</option>
                  {openInvoices.map((invoice: any) => (
                   <option key={invoice.id} value={invoice.id}>
                        {invoice.number} - {invoice.customer?.name} - {t('متبقي')}
                        {money(Number(invoice.total) - Number(invoice.paidAmount))}

                   </option>
                  ))}
              </select>
         </div>
         <div className="grid gap-4 md:grid-cols-2">
              <div>

                  <label className="label">{t('التاريخ')}</label>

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
    <label className="label">{t('المبلغ')}</label>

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
    <label className="label">{t('طريقة الدفع')}</label>
    <select

        className="input"
        value={form.paymentMethod}
        onChange={(event) =>
            setForm({ ...form, paymentMethod: event.target.value })

        }
    >
        <option value="cash">{t('نقدي')}</option>
        <option value="bank">{t('تحويل بنكي')}</option>
        <option value="card">{t('بطاقة')}</option>

        <option value="cheque">{t('شيك')}</option>
    </select>
</div>
<div>
    <label className="label">{t('المرجع')}</label>
    <input

        className="input"

                               value={form.reference}
                               onChange={(event) =>

                                   setForm({ ...form, reference: event.target.value })
                               }
                           />
                       </div>
                    </div>
                    <button className="btn-primary w-full">{t('حفظ وترحيل')}</button>

                </form>
            </Modal>
         </>
    );

}
