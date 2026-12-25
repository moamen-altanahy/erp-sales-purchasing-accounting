import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from '../../common/decorators/public.decorator';
import { REDIS } from '../../database/database.module';
import { logJson } from '../../common/logger';

const STARTED_AT = Date.now();
const VERSION = process.env.APP_VERSION || '1.1.0';
// Vercel knows which commit it built and exports it; without this the field read "dev" on every
// deployment, which is exactly the question a reader of the health check is trying to answer.
const COMMIT = process.env.GIT_COMMIT || process.env.VERCEL_GIT_COMMIT_SHA || 'dev';
// Which branch this build came from, so a page can read the numbers of its own environment rather
// than of whichever branch happens to be the default.
const BRANCH = process.env.GIT_BRANCH || process.env.VERCEL_GIT_COMMIT_REF || 'dev';
// The host this build actually reads, never the credentials. A health check that says only "db ok"
// cannot answer which database the running deployment is pointed at, which is the question that
// matters when a database variable changes after the build.
const DATABASE_HOST = (() => {
    const raw = process.env.DATABASE_URL || '';
    if (!raw) return null;
    try {
        return new URL(raw).hostname || null;
    } catch {
        return null;
    }
})();

/** Liveness and readiness in one call: the process, the database and the cache. */
@ApiTags('health')
@Controller('health')
export class HealthController {
    constructor(private ds: DataSource, @Inject(REDIS) private cache: any) {}

    @Public()
    @Get()
    async check(@Res({ passthrough: true }) res: any) {
        const checks: Record<string, any> = {};

        const dbStart = Date.now();
        try {
            await this.ds.query('SELECT 1');
            checks.db = { ok: true, ms: Date.now() - dbStart };
        } catch (e) {
            checks.db = { ok: false, ms: Date.now() - dbStart, error: String(e?.message || e) };
        }

        const cacheStart = Date.now();
        try {
            const isRedis = typeof this.cache?.ping === 'function';
            if (isRedis) await this.cache.ping();
            else if (typeof this.cache?.get === 'function') await this.cache.get('__health__');
            checks.cache = { ok: true, ms: Date.now() - cacheStart, driver: isRedis ? 'redis' : 'memory' };
        } catch (e) {
            checks.cache = { ok: false, ms: Date.now() - cacheStart, error: String(e?.message || e) };
        }

        const ok = Object.values(checks).every((c: any) => c.ok);
        if (!ok) {
            res.status(503);
            logJson('error', 'health_failed', { checks });
        }
        return {
            status: ok ? 'ok' : 'degraded',
            version: VERSION,
            commit: COMMIT,
            branch: BRANCH,
            database_host: DATABASE_HOST,
            uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
            checks,
        };
    }
}
