import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { Like, Repository } from 'typeorm';
import { ActivityLog } from '../core/activity-log.entity';
import { Public } from '../../common/decorators/public.decorator';

/**
 * The guided demo a visitor can run inside the live app. Everything here is real: the same activity
 * table the audit log reads, the same rate limiter, the same validation pipeline. It only ever
 * writes a demo row, never business data.
 */
@ApiTags('demo')
@Controller('demo')
export class DemoController {
    constructor(@InjectRepository(ActivityLog) private activity: Repository<ActivityLog>) {}

    @Public()
    @Throttle({ default: { limit: 5, ttl: 60_000 } })
    @Post('ping')
    ping() {
        return { ok: true, at: new Date().toISOString() };
    }

    @Public()
    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post('note')
    async note(@Body() body: any, @Req() req: any) {
        const row = this.activity.create({
            companyId: body?.companyId || (await this.firstCompanyId()),
            userId: null,
            entityType: 'demo',
            entityId: null,
            action: 'demo.note',
            userName: 'visitor',
            summary: String(body?.note || 'visit from the guided demo').slice(0, 200),
            meta: { requestId: req.requestId },
        } as any);
        const saved = await this.activity.save(row);
        return { id: (saved as any).id, action: 'demo.note', createdAt: (saved as any).createdAt };
    }

    private async firstCompanyId(): Promise<string | null> {
        const rows = await this.activity.query('SELECT id FROM companies ORDER BY created_at ASC LIMIT 1');
        return rows[0]?.id || null;
    }

    @Public()
    @Get('audit')
    async audit() {
        // Only the demo's own rows. The activity table also holds real business writes, and a
        // public endpoint that reads them would hand out another company's customer names in the
        // summaries. A visitor sees proof that the log is written, and nothing else.
        const rows = await this.activity.find({ where: { action: Like('demo.%') }, order: { createdAt: 'DESC' }, take: 5 });
        const recorded = await this.activity.count();
        return rows.map((r: any) => ({
            id: r.id,
            entityType: r.entityType,
            action: r.action,
            createdAt: r.createdAt,
            note: r.summary || null,
            auditRowsInTheLog: recorded,
        }));
    }
}
