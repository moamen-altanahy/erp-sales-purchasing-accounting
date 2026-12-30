import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsNumber, IsString, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { Like, Repository } from 'typeorm';
import { ActivityLog } from '../core/activity-log.entity';
import { Product } from '../products/product.entity';

/** The same shape an invoice line has, so the boundary refusals below are the real ones. */
class BoundaryLineDto {
    @IsString()
    sku: string;

    @Type(() => Number)
    @IsNumber()
    @Min(1)
    @Max(1_000_000)
    quantity: number;

    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    @Max(1_000_000_000)
    unitPrice: number;
}
import { Public } from '../../common/decorators/public.decorator';
import { DemoSessionService } from './demo-session.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

/**
 * The guided demo a visitor can run inside the live app. Everything here is real: the same activity
 * table the audit log reads, the same rate limiter, the same validation pipeline. It only ever
 * writes a demo row, never business data.
 */
@ApiTags('demo')
@Controller('demo')
export class DemoController {
    constructor(
        @InjectRepository(ActivityLog) private activity: Repository<ActivityLog>,
        private ds: DataSource,
        private sessions: DemoSessionService,
    ) {}

    /**
     * One button, no signup: a visitor gets their own company, seeded, and a token for it.
     * Throttled per IP so a curious visitor cannot fill the database with demo companies.
     */
    @Public()
    // Five a minute per address is right for a visitor and far too tight for the test suite, which
    // makes a session per case. The limit is therefore configured, with the visitor's number as the
    // default, so production behaviour is unchanged and CI can raise it.
    @Throttle({ default: { limit: Number(process.env.DEMO_SESSION_LIMIT || 5), ttl: 60_000 } })
    @Post('session')
    async startSession() {
        return this.sessions.create();
    }

    /** Clears this visitor's play and hands back a fresh demo session. */
    @Throttle({ default: { limit: Number(process.env.DEMO_SESSION_LIMIT || 5), ttl: 60_000 } })
    @Post('session/reset')
    async resetSession(@CurrentUser() user: any) {
        return this.sessions.reset({ companyId: user.companyId });
    }

    /** The row counts the seed produced, so the seed can be checked instead of assumed. */
    @Public()
    @Throttle({ default: { limit: 30, ttl: 60_000 } })
    @Get('seed')
    async seedCounts() {
        const tables = ['companies', 'users', 'customers', 'suppliers', 'products', 'invoices', 'invoice_items', 'journal_entries', 'journal_lines', 'payments', 'inventory_movements', 'activity_logs'];
        const rows: Record<string, number | string> = {};
        for (const t of tables) {
            try {
                const r = await this.ds.query(`SELECT count(*)::int AS n FROM ${t}`);
                rows[t] = r[0].n;
            } catch (e: any) {
                // A table that does not exist is an answer, not a 500: it tells you the schema is not
                // there and which half of the seed never ran.
                rows[t] = 'missing';
            }
        }
        let seedMarkers: string[] | null = null;
        try {
            const markers = await this.ds.query(`SELECT key FROM seed_state ORDER BY key`);
            seedMarkers = markers.map((m: any) => m.key);
        } catch {
            // seed_state is created before the seed's transaction, so a missing table means the seed
            // never started at all - the flag was off, not the data.
            seedMarkers = null;
        }
        // The flag decides whether the seed runs at all on this host, so a reader can tell "the
        // seed never ran" from "the seed ran and something failed" without the platform's logs.
        const seedOnBoot = String(process.env.SEED_ON_BOOT || '').toLowerCase() === 'true';
        let purchaseInvoices: number | null = null;
        try {
            const n = await this.ds.query(`SELECT count(*)::int AS n FROM purchase_invoices`);
            purchaseInvoices = n[0].n;
        } catch {
            purchaseInvoices = null;
        }
        return { rows, seedMarkers, seedOnBoot, purchaseInvoices };
    }

    /** Zero, negative and an absurd number, refused by the same validation an invoice line uses. */
    @Public()
    @Throttle({ default: { limit: 20, ttl: 60_000 } })
    @Post('boundary')
    boundary(@Body() body: BoundaryLineDto) {
        const lineTotal = Math.round(body.quantity * body.unitPrice * 100) / 100;
        return { accepted: true, lineTotal, echo: body };
    }

    /**
     * A duplicate and a rollback, in one call: the same SKU is inserted twice inside a transaction
     * that is then rolled back, so the unique constraint answers and no probe row survives.
     */
    @Public()
    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post('duplicate')
    async duplicate() {
        const companyId = await this.firstCompanyId();
        const sku = 'SKU-DEMO-DUP';
        const out: any = { sku };
        await this.ds
            .transaction(async (m) => {
                const row = { companyId, sku, name: 'a duplicate probe', price: 1, cost: 1, stockQty: 0, reorderLevel: 0, taxRate: 14, unit: 'قطعة', category: 'demo' } as any;
                try {
                    await m.insert(Product, row);
                    out.firstInsert = 'accepted';
                } catch (e: any) {
                    out.firstInsert = 'refused with ' + (e.code || e.message);
                }
                try {
                    await m.insert(Product, row);
                    out.secondInsert = 'accepted, which means the constraint did not fire';
                } catch (e: any) {
                    out.secondInsert = 'refused with ' + (e.code || e.message);
                }
                throw new Error('rollback the probe');
            })
            .catch(() => undefined);
        const left = await this.ds.getRepository(Product).count({ where: { sku } });
        return { ...out, rolledBack: true, rowsLeftBehind: left };
    }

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
