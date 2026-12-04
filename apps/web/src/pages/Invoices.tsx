import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '../lib/api';
import { money } from '../lib/format';
import { Badge, Loading, PageHeader } from '../components/ui';
import { DataTable } from '../components/DataTable';

export default function Invoices() {
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: ['invoices'],
        queryFn: () => api.get('/invoices', { params: { limit: 100 } }),
    });

    const post = useMutation({
        mutationFn: (id: string) => api.post(`/invoices/${id}/post`),
        onSuccess: () => {

             toast.success('تم ترحيل الفاتورة والقيد المحاسبي');
             queryClient.invalidateQueries({ queryKey: ['invoices'] });
             queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        },
        onError: (error: Error) => toast.error(error.message),

    });

    const printPdf = async (id: string) => {
        try {
            const blob: any = await api.get(`/invoices/${id}/pdf`, { responseType: 'blob' });
            window.open(URL.createObjectURL(blob), '_blank');
        } catch (error: any) {
            toast.error(error.message);
        }
    };

    if (query.isLoading) return <Loading />;

    return (
        <>
             <PageHeader
                title="فواتير المبيعات"
                action={
                    <Link className="btn-primary" to="/invoices/new">

                       <Plus className="h-4 w-4" />
                       فاتورة جديدة
                    </Link>
                }
             />

             <DataTable

rows={query.data?.items || []}
columns={[
    { key: 'number', title: 'رقم الفاتورة' },
    {

         key: 'customer',
         title: 'العميل',
         render: (row: any) => row.customer?.name,
    },

    { key: 'date', title: 'التاريخ' },
    {
         key: 'total',
         title: 'الإجمالي',

         render: (row: any) => money(row.total),
    },
    {
         key: 'paidAmount',
         title: 'المدفوع',
         render: (row: any) => money(row.paidAmount),
    },

    {
         key: 'status',
         title: 'الحالة',
         render: (row: any) => <Badge status={row.status} />,

    },
    {
        key: 'actions',
        title: 'إجراء',
        render: (row: any) => {
            const canPost = row.status === 'draft';
            const canPdf = import.meta.env.VITE_ENABLE_PDF !== 'false';
            if (!canPost && !canPdf) return null;
            return (
            <div className="flex gap-2">
                {canPost && (
                    <button
                        className="btn-primary py-1"
                        onClick={() => {
                            if (confirm('ترحيل الفاتورة وخصم المخزون؟')) post.mutate(row.id);
                        }}
                    >
                        ترحيل
                    </button>
                )}
                {canPdf && (
                    <button className="btn-secondary py-1" onClick={() => printPdf(row.id)}>
                        PDF
                    </button>
                )}
            </div>
            );
        },
    },
                ]}
            />
        </>
    );
}
