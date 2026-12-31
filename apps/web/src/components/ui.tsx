import { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useI18n } from '../lib/i18n';

export function PageHeader({

    title,
    description,
    action,
}: {
    title: string;

    description?: string;
    action?: ReactNode;
}) {
    return (

         <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
                {description && (
                     <p className="mt-1 text-sm text-slate-500">{description}</p>
                )}

            </div>
            {action}
         </div>
    );
}

export function Loading() {
    return (
         <div className="flex min-h-56 items-center justify-center text-blue-600">

            <Loader2 className="h-7 w-7 animate-spin" />
         </div>
    );
}

export function Empty({ text }: { text?: string }) {
    const { t } = useI18n();
    return (
        /* i18n-key: rendered through t() - the default is a dictionary key, the caller's text is data */
        <div className="p-10 text-center text-sm text-slate-500">{t(text ?? 'لا توجد بيانات')}</div>
    );
}

export function Modal({
    open,

    title,
    children,

    onClose,
}: {
    open: boolean;
    title: string;
    children: ReactNode;
    onClose: () => void;

}) {
    if (!open) return null;
    return (
         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-

4">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white
shadow-xl">
                <div className="flex items-center justify-between border-b p-4">

                    <h2 className="font-bold">{title}</h2>
                    <button className="text-2xl text-slate-500" onClick={onClose}>
                       ×
                    </button>
                </div>

                <div className="p-5">{children}</div>
            </div>
         </div>
    );
}

export function Badge({ status }: { status: string }) {
    const { t } = useI18n();
    const labels: Record<string, string> = {
         draft: 'مسودة',  // i18n-key: rendered through t()
         posted: 'مرحلة',  // i18n-key: rendered through t()

         partially_paid: 'مدفوعة جزئًيا',  // i18n-key: rendered through t()
         paid: 'مدفوعة',  // i18n-key: rendered through t()
         cancelled: 'ملغاة',  // i18n-key: rendered through t()
         void: 'معكوسة',  // i18n-key: rendered through t()
    };

    const colors: Record<string, string> = {
         draft: 'bg-slate-100 text-slate-700',
         posted: 'bg-blue-100 text-blue-700',
         partially_paid: 'bg-amber-100 text-amber-700',

         paid: 'bg-green-100 text-green-700',
         cancelled: 'bg-red-100 text-red-700',
         void: 'bg-red-100 text-red-700',

    };
    return (

         <span
             className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                colors[status] || 'bg-slate-100'
             }`}

         >
             {t(labels[status] || status)}
         </span>
    );
}
