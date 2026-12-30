import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DataTable } from '../components/DataTable';
import { Loading, PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';

export default function ActivityLog() {
    const { t } = useI18n();
    const { can } = useAuth();
    const query = useQuery({ queryKey: ['activity'], queryFn: () => api.get('/activity-logs', { params: { limit: 200 } }) });

    const downloadBackup = async () => {
        try {
            const data = await api.get('/backup/export');
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `erp-backup-${new Date().toISOString().slice(0, 10)}.json`;
            link.click();
            URL.revokeObjectURL(url);
            toast.success(t('تم تنزيل نسخة احتياطية من بيانات الشركة'));
        } catch (error: any) {
            toast.error(error.message);
        }
    };

    if (query.isLoading) return <Loading />;
    const rows = query.data?.items || query.data || [];

    return (
        <>
            <PageHeader
                title={t('سجل النشاط')}
                description={t('كل عمليات الإضافة والتعديل والترحيل مسجلة هنا')}
                action={
                    can('backup.manage') && (
                        <button className="btn-secondary" onClick={downloadBackup}>
                            <Download className="h-4 w-4" /> {t('نسخة احتياطية (JSON)')}
                        </button>
                    )
                }
            />

            <DataTable
                rows={rows}
                columns={[
                    { key: 'createdAt', title: t('التاريخ'), render: (row: any) => new Date(row.createdAt).toLocaleString(t('ar-EG')) },
                    { key: 'userName', title: t('المستخدم'), render: (row: any) => row.userName || row.user?.fullName || '-' },
                    { key: 'action', title: t('العملية') },
                    { key: 'entityType', title: t('النوع') },
                    { key: 'summary', title: t('التفاصيل') },
                ]}
            />
        </>
    );
}
