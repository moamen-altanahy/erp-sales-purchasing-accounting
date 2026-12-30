import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';

import { DataTable } from '../components/DataTable';
import { Loading, PageHeader } from '../components/ui';

const typeLabel = (t: (arabic: string) => string): Record<string, string> => ({
    asset: t('أصول'),
    liability: t('خصوم'),
    equity: t('حقوق ملكية'),
    revenue: t('إيرادات'),
    expense: t('مصروفات'),
});

export default function Accounts() {
    const { t } = useI18n();
    const typeText = typeLabel(t);
     const query = useQuery({
        queryKey: ['accounts'],
        queryFn: () => api.get('/accounting/accounts'),

     });

     if (query.isLoading) return <Loading />;

     return (
        <>
             <PageHeader
                title={t('دليل الحسابات')}
                description={t('شجرة الحسابات الافتراضية للشركة')}
             />
             <DataTable

                rows={query.data || []}
                columns={[
                    { key: 'code', title: t('رقم الحساب') },
                    { key: 'name', title: t('اسم الحساب') },

                    {
                         key: 'type',
                         title: t('النوع'),
                         render: (row: any) => typeText[row.type] || row.type,

                    },
                    {
                         key: 'isGroup',
                         title: t('التصنيف'),
                         render: (row: any) => (row.isGroup ? t('مجموعة') : t('حساب حركة'))

                     },
                     {

                          key: 'isActive',
                          title: t('الحالة'),
                          render: (row: any) => (row.isActive ? t('نشط') : t('موقوف'))
                     },

                ]}
            />
        </>
    );
}
