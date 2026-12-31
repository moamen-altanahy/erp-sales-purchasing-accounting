import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * One template company, seeded once, copied per trial session. Without this table a deployment
 * with DB_SYNC=false has nowhere to record the template and would seed one per session again.
 * Idempotent, and harmless on a database that has no companies table yet.
 */
export class DemoTemplate1797300000000 implements MigrationInterface {
    name = 'DemoTemplate1797300000000';

    async up(q: QueryRunner): Promise<void> {
        const exists = await q.query(`SELECT to_regclass('public.companies') AS t`);
        if (!exists?.[0]?.t) return;
        await q.query(`CREATE TABLE IF NOT EXISTS demo_template (
            id text PRIMARY KEY,
            company_id uuid NOT NULL,
            built_at timestamptz NOT NULL DEFAULT now()
        )`);
    }

    async down(q: QueryRunner): Promise<void> {
        await q.query(`DROP TABLE IF EXISTS demo_template`);
    }
}
