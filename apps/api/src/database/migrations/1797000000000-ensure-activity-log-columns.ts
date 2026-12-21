import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The audit table gained two columns after it had already been created in a deployed database
 * (ip and request_id). A deployment with DB_SYNC=false never adds them, so every audit insert
 * failed with `column "ip" does not exist` and the demo's two audit routes answered 500 while
 * the tests, running against a freshly synchronised database, stayed green.
 *
 * This migration is idempotent and safe on a database that has no activity_logs table yet:
 * it does nothing there and leaves creation to synchronize. On a database that has the table
 * but is missing a column, it adds the column and the index the entity declares.
 */
export class EnsureActivityLogColumns1797000000000 implements MigrationInterface {
    name = 'EnsureActivityLogColumns1797000000000';

    async up(q: QueryRunner): Promise<void> {
        const exists = await q.query(`SELECT to_regclass('public.activity_logs') AS t`);
        if (!exists?.[0]?.t) return;

        await q.query(`ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS ip varchar(64)`);
        await q.query(`ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS request_id varchar(128)`);
        await q.query(`CREATE INDEX IF NOT EXISTS idx_activity_logs_request_id ON activity_logs (request_id)`);
        await q.query(`CREATE INDEX IF NOT EXISTS idx_activity_logs_company_id_created_at ON activity_logs (company_id, created_at)`);
    }

    async down(q: QueryRunner): Promise<void> {
        const exists = await q.query(`SELECT to_regclass('public.activity_logs') AS t`);
        if (!exists?.[0]?.t) return;
        await q.query(`DROP INDEX IF EXISTS idx_activity_logs_company_id_created_at`);
        await q.query(`DROP INDEX IF EXISTS idx_activity_logs_request_id`);
        await q.query(`ALTER TABLE activity_logs DROP COLUMN IF EXISTS request_id`);
        await q.query(`ALTER TABLE activity_logs DROP COLUMN IF EXISTS ip`);
    }
}
