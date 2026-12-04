import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

import { DataTable } from '../components/DataTable';
import { Loading, PageHeader } from '../components/ui';

const typeText: Record<string, string> = {
     asset: 'أصول',
     liability: 'خصوم',
     equity: 'حقوق ملكية',

     revenue: 'إيرادات',
     expense: 'مصروفات',
};

export default function Accounts() {
     const query = useQuery({
        queryKey: ['accounts'],
        queryFn: () => api.get('/accounting/accounts'),

     });

     if (query.isLoading) return <Loading />;

     return (
        <>
             <PageHeader
                title="دليل الحسابات"
                description="شجرة الحسابات الافتراضية للشركة"
             />
             <DataTable

                rows={query.data || []}
                columns={[
                    { key: 'code', title: 'رقم الحساب' },
                    { key: 'name', title: 'اسم الحساب' },

                    {
                         key: 'type',
                         title: 'النوع',
                         render: (row: any) => typeText[row.type] || row.type,

                    },
                    {
                         key: 'isGroup',
                         title: 'التصنيف',
                         render: (row: any) => (row.isGroup ? 'مجموعة' : 'حساب حركة')

                     },
                     {

                          key: 'isActive',
                          title: 'الحالة',
                          render: (row: any) => (row.isActive ? 'نشط' : 'موقوف')
                     },

                ]}
            />
        </>
    );
}
