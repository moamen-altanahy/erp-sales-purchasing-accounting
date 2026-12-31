// Copying a trial company instead of seeding one.
//
// Seeding a month of trading per visitor took about thirty seconds: chart of accounts, ten
// customers, five suppliers, twelve products with opening stock, three purchases posted, then
// thirty days of invoices each posted, all sequential inside one request. The work is the same
// for every visitor, so it is done once into a template company and copied per session.
//
// The copy keeps the isolation rule: every row is inserted under the new company id, and every
// foreign key is remapped to the copy's own rows, so a session can never reach the template or
// another session. Row ids are new, so a link to one session's invoice means nothing in the next.

import type { EntityManager } from 'typeorm';

/** What the copy needs from a connection: a query method. A DataSource and a transaction manager both have it. */
type Queryable = Pick<EntityManager, 'query'>;

/** Parent tables first: a child is only copied after the table its foreign keys point at. */
export const COPY_TABLES: Array<{ table: string; scope: 'company' | string }> = [
    { table: 'accounts', scope: 'company' },
    { table: 'roles', scope: 'company' },
    { table: 'users', scope: 'company' },
    { table: 'customers', scope: 'company' },
    { table: 'suppliers', scope: 'company' },
    { table: 'products', scope: 'company' },
    { table: 'doc_sequences', scope: 'company' },
    { table: 'journal_entries', scope: 'company' },
    { table: 'journal_lines', scope: 'entry_id' },
    { table: 'purchase_invoices', scope: 'company' },
    { table: 'purchase_items', scope: 'purchase_id' },
    { table: 'invoices', scope: 'company' },
    { table: 'invoice_items', scope: 'invoice_id' },
    { table: 'payments', scope: 'company' },
    { table: 'inventory_movements', scope: 'company' },
    { table: 'sales_returns', scope: 'company' },
    { table: 'sales_return_items', scope: 'return_id' },
    { table: 'supplier_payments', scope: 'company' },
];

/** A foreign-key column and the table its values point at. */
const REFERENCES: Record<string, string> = {
    customer_id: 'customers',
    supplier_id: 'suppliers',
    product_id: 'products',
    invoice_id: 'invoices',
    entry_id: 'journal_entries',
    account_id: 'accounts',
    role_id: 'roles',
    purchase_id: 'purchase_invoices',
    return_id: 'sales_returns',
    created_by: 'users',
    updated_by: 'users',
};

/** Columns a copy must not carry over as they are. */
const REWRITE: Record<string, string> = {
    // Users are unique by email, so a copy gets its own addresses.
    email: `'visitor.' || substr(md5(random()::text), 1, 6) || '@trial.local'`,
    // A copied book starts with no login history and no audit trail of its own.
    last_login_at: 'NULL',
};

type Column = { name: string; generated: boolean };

async function columnsOf(ds: Queryable, table: string): Promise<Column[]> {
    const rows = await ds.query(
        `SELECT column_name AS name, is_generated AS generated
           FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1
          ORDER BY ordinal_position`,
        [table],
    );
    return rows.map((r: any) => ({ name: r.name, generated: r.generated !== 'NEVER' }));
}

/**
 * Copies every row the template company owns into `targetId`, remapping ids and foreign keys.
 * Runs inside the caller's transaction: a half-copied session is never visible.
 */
export async function copyTemplate(ds: Queryable, templateId: string, targetId: string): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const { table, scope } of COPY_TABLES) {
        const where = scope === 'company'
            ? `company_id = $1`
            : `${scope} IN (SELECT id FROM ${REFERENCES[scope]} WHERE company_id = $1)`;
        await ds.query(`CREATE TEMP TABLE map_${table} ON COMMIT DROP AS
            SELECT id AS old, gen_random_uuid() AS new FROM ${table} WHERE ${where}`, [templateId]);

        const cols = (await columnsOf(ds, table)).filter((c) => !c.generated);
        const names = cols.map((c) => `"${c.name}"`).join(', ');
        const values = cols.map((c) => {
            if (c.name === 'id') return `m.new`;
            if (c.name === 'company_id') return `$1::uuid`;
            if (REWRITE[c.name]) return REWRITE[c.name];
            const parent = REFERENCES[c.name];
            if (parent) return `(SELECT p.new FROM map_${parent} p WHERE p.old = t."${c.name}")`;
            return `t."${c.name}"`;
        }).join(', ');

        // A child table has no company_id column, so its statement names no parameter at all and
        // must be sent with none: a bind message with an unused value is an error, not a no-op.
        const params = cols.some((c) => c.name === 'company_id') ? [targetId] : [];
        const result = await ds.query(
            `INSERT INTO ${table} (${names})
             SELECT ${values} FROM ${table} t JOIN map_${table} m ON m.old = t.id`,
            params,
        );
        counts[table] = result?.rowCount ?? result?.[1]?.rowCount ?? 0;
    }
    return counts;
}
