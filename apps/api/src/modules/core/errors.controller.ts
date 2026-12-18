import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { MoreThan, Repository } from 'typeorm';
import { ErrorEvent } from './error-event.entity';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';
import { logJson } from '../../common/logger';

const MAX = 4000;

/** The browser reports uncaught errors here; the same table backs the error panel on /status. */
@ApiTags('errors')
@Controller('errors')
export class ErrorsController {
    constructor(@InjectRepository(ErrorEvent) private repo: Repository<ErrorEvent>) {}

    @Public()
    @Throttle({ default: { limit: 30, ttl: 60_000 } })
    @Post()
    async report(@Body() body: any, @Req() req: any) {
        const message = String(body?.message || '').slice(0, MAX);
        if (!message) return { stored: false };
        const row = this.repo.create({
            message,
            stack: body?.stack ? String(body.stack).slice(0, MAX) : null,
            url: body?.url ? String(body.url).slice(0, 500) : null,
            userAgent: (req.headers['user-agent'] || '').slice(0, 500),
            requestId: req.requestId,
            source: body?.source === 'server' ? 'server' : 'client',
        });
        try {
            await this.repo.save(row);
        } catch (e) {
            logJson('error', 'error_event_save_failed', { error: String(e?.message || e) });
            return { stored: false };
        }
        logJson('warn', 'client_error', { message, url: row.url, requestId: req.requestId });
        return { stored: true };
    }

    @Get('summary')
    @RequirePermissions(PERMISSIONS.AUDIT_READ)
    async summary(@Query('hours') hours?: string) {
        const since = new Date(Date.now() - (parseInt(hours || '24', 10) || 24) * 3600_000);
        const [count, recent] = await this.repo.findAndCount({
            where: { createdAt: MoreThan(since) },
            order: { createdAt: 'DESC' },
            take: 5,
        });
        return { since, count, recent };
    }
}
