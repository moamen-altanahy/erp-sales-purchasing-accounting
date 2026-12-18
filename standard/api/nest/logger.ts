/** One JSON object per line, so any log collector can parse it without a parser config. */
type Level = 'info' | 'warn' | 'error';

export function logJson(level: Level, msg: string, fields: Record<string, any> = {}) {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
    if (level === 'error') process.stderr.write(line + '\n');
    else process.stdout.write(line + '\n');
}
