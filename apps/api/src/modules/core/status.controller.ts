import { Controller, Get, Header, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { Public } from '../../common/decorators/public.decorator';
import { REDIS } from '../../database/database.module';
import { ErrorEvent } from './error-event.entity';
import { STATUS } from './status.generated';

/**
 * The numbers behind the in-app Status page. Everything here is measured: the CI numbers come
 * from the file CI writes, the rest is measured on this request.
 */
@ApiTags('status')
@Controller('status')
export class StatusController {
    constructor(
        private ds: DataSource,
        @Inject(REDIS) private cache: any,
        @InjectRepository(ErrorEvent) private errors: Repository<ErrorEvent>,
    ) {}

    @Public()
    @Get()
    // The portfolio asks this from every card and our own watch asks it on a timer. The answer
    // holds for minutes, so the edge answers it and no function runs: Fluid CPU is only spent
    // while code is running, and a cached response runs nothing.
    // The traffic that asks this is machines, not people: on the sibling Node app the same path took
    // 267 of 452 requests in a day, from headless browsers and curl on hosting ASNs. The numbers only
    // change when CI commits them, so the edge holds the answer for an hour instead of five minutes.
    @Header('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600')
    async status() {
        const dbStart = process.hrtime.bigint();
        let dbOk = true;
        try {
            await this.ds.query('SELECT 1');
        } catch {
            dbOk = false;
        }
        const dbMs = Number(process.hrtime.bigint() - dbStart) / 1e6;

        let cacheOk = true;
        try {
            if (typeof this.cache?.ping === 'function') await this.cache.ping();
            else if (typeof this.cache?.get === 'function') await this.cache.get('__status__');
        } catch {
            cacheOk = false;
        }

        let errors24h: number | null = null;
        try {
            errors24h = await this.errors.count({ where: { createdAt: MoreThan(new Date(Date.now() - 86_400_000)) } });
        } catch {
            errors24h = null;
        }

        return {
            ci: STATUS,
            live: {
                status: dbOk && cacheOk ? 'ok' : 'degraded',
                db: { ok: dbOk, ms: Math.round(dbMs * 10) / 10 },
                cache: { ok: cacheOk },
                errors24h,
                checkedAt: new Date().toISOString(),
                uptimeSeconds: Math.round(process.uptime()),
                node: process.version,
                buildCommit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT || 'dev',
                buildBranch: process.env.VERCEL_GIT_COMMIT_REF || 'unknown',
            },
        };
    }
}
