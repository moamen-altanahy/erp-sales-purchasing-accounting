/**
 * The interface opens in English, and Arabic stays whole behind the switch.
 *
 * The rule that keeps it true: every Arabic string on a screen is a dictionary key, written as
 * t('...'). The dictionary lives in lib/i18n.tsx, which is the one file allowed to hold Arabic on
 * its own. Anything else that reaches a screen in Arabic is a string nobody translated, and this
 * test names the file and the line instead of letting it ship.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '../../../web/src');
const ARABIC = /[\u0600-\u06FF]/;
const ALLOWED = ['lib/i18n.tsx'];

function walk(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) out.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(name)) out.push(full);
    }
    return out;
}

describe('the English default', () => {
    it('keeps every Arabic string on a screen inside the dictionary call', () => {
        const offenders: string[] = [];
        for (const file of walk(ROOT)) {
            if (ALLOWED.some((a) => file.endsWith(a))) continue;
            const lines = readFileSync(file, 'utf8').split('\n');
            lines.forEach((line, i) => {
                if (!ARABIC.test(line)) return;
                const trimmed = line.trim();
                if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
                // A marked line holds dictionary keys that the place rendering it passes through t().
                if (trimmed.includes('i18n-key')) return;
                // Arabic inside t('...') is the source string, which the dictionary translates.
                const withoutKeys = line.replace(/t\((['"])([^'"]*)\1\)/g, '');
                if (ARABIC.test(withoutKeys)) offenders.push(`${file.replace(ROOT, '')}:${i + 1}: ${trimmed.slice(0, 90)}`);
            });
        }
        expect(offenders).toEqual([]);
    });
});
