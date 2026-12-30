import { useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';

/** The key that marks this browser as being inside a demo session, and when it ends. */
export const DEMO_KEY = 'erp_demo_expires';

export function startDemoSession(payload: any) {
    localStorage.setItem('erp_token', payload.accessToken);
    localStorage.setItem('erp_company_id', payload.company.id);
    localStorage.setItem(DEMO_KEY, payload.expiresAt);
}

/**
 * The band a visitor sees on every screen while they are in the demo.
 *
 * It says what this is, how long it lasts and how to start over, and it is the only place the
 * reset lives, so nobody has to guess whether the numbers on screen are theirs. The visitor sees
 * "trial mode": the word demo belongs in the code and the URL, not on their screen.
 */
export function DemoBanner() {
    const { t } = useI18n();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const expires = localStorage.getItem(DEMO_KEY);
    if (!expires) return null;

    const minutesLeft = Math.max(0, Math.round((new Date(expires).getTime() - Date.now()) / 60000));

    const reset = async () => {
        setBusy(true);
        setError(null);
        try {
            const fresh = await api.post('/demo/session/reset');
            startDemoSession(fresh);
            location.href = '/';
        } catch (e: any) {
            setError(e.message);
            setBusy(false);
        }
    };

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white">
                    {t('وضع التجربة')}
                </span>
                <span>{t('هذه شركة نموذجية جُهّزت لزيارتك، ولا تصل إلى دفاتر أي شركة حقيقية.')}</span>
                <span className="text-xs text-amber-800">
                    {t('تنتهي بعد')} {minutesLeft} {t('دقيقة')}
                </span>
                {error && <span className="text-xs font-medium text-red-700">{error}</span>}
            </div>
            <button
                onClick={reset}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60"
            >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                {t('إعادة الضبط')}
            </button>
        </div>
    );
}
