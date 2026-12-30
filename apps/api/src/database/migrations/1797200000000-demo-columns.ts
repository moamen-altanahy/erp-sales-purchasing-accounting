import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The trial session needs three columns on companies. A deployment with DB_SYNC=false never adds
 * them, and the trial endpoint would then answer 500 on the live site, which is worse than not
 * having the button at all.
 *
 * Idempotent, and safe on a database that has no companies table yet: it does nothing there and
 * leaves creation to synchronize.
 */
export class DemoColumns1797200000000 implements MigrationInterface {
    name = 'DemoColumns1797200000000';

    async up(q: QueryRunner): Promise<void> {
        const exists = await q.query(`SELECT to_regclass('public.companies') AS t`);
        if (!exists?.[0]?.t) return;
        await q.query(`ALTER TABLE companies ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false`);
        await q.query(`ALTER TABLE companies ADD COLUMN IF NOT EXISTS demo_expires_at timestamptz`);
        await q.query(`ALTER TABLE companies ADD COLUMN IF NOT EXISTS demo_seeded_invoices integer NOT NULL DEFAULT 0`);
        await q.query(`CREATE INDEX IF NOT EXISTS idx_companies_is_demo ON companies (is_demo)`);
    }

    async down(q: QueryRunner): Promise<void> {
        const exists = await q.query(`SELECT to_regclass('public.companies') AS t`);
        if (!exists?.[0]?.t) return;
        await q.query(`DROP INDEX IF EXISTS idx_companies_is_demo`);
        await q.query(`ALTER TABLE companies DROP COLUMN IF EXISTS demo_seeded_invoices`);
        await q.query(`ALTER TABLE companies DROP COLUMN IF EXISTS demo_expires_at`);
        await q.query(`ALTER TABLE companies DROP COLUMN IF EXISTS is_demo`);
    }
}
