import { MigrationInterface, QueryRunner } from 'typeorm';
import { ANALYTICS_VIEWS_SQL } from '../../modules/analytics/analytics.views';

/**
 * A deployment with DB_SYNC=false never creates the analytics views by itself, and without them
 * every analytics endpoint would answer 500 while a freshly synchronised test database stayed
 * green - the same class of gap that the activity_logs migration fixed.
 *
 * The statements are CREATE OR REPLACE VIEW only: nothing is altered, dropped or backfilled, so
 * this migration cannot damage existing data and is safe to run on every boot.
 */
export class AnalyticsViews1797100000000 implements MigrationInterface {
  name = 'AnalyticsViews1797100000000';

  async up(q: QueryRunner): Promise<void> {
    // TypeORM runs migrations before synchronize, so on a brand-new database the ERP tables this
    // layer projects do not exist yet and every CREATE VIEW would fail - taking the whole boot with
    // it. In that case there is nothing to do here: AnalyticsService.onModuleInit creates the views
    // after synchronize, with the same statements. A database that already has the tables gets them
    // now, which is the case the migration exists for (DB_SYNC=false).
    const exists = await q.query(`SELECT to_regclass('public.invoices') AS t`);
    if (!exists?.[0]?.t) return;
    for (const sql of ANALYTICS_VIEWS_SQL) {
      await q.query(sql);
    }
  }

  async down(q: QueryRunner): Promise<void> {
    // Views only: the ERP tables are untouched, so dropping the schema removes nothing else.
    await q.query(`DROP SCHEMA IF EXISTS analytics CASCADE`);
  }
}
