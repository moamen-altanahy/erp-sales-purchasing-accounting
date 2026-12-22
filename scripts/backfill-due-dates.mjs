#!/usr/bin/env node
/**
 * One-off data fix: give the seeded demo invoices real payment terms.
 *
 * The base seed writes due_date = invoice date, so every invoice is overdue the moment it is issued
 * and the collections screen reports 100% of receivables as late. That is a false story about a
 * business that gets paid, so the demo rows get 15 or 30 day terms instead - the same terms the seed
 * now writes for new invoices.
 *
 * What it will not do:
 *  - it never touches an invoice whose due_date is not equal to its date, so any invoice a person
 *    edited or any invoice created after this fix keeps its terms;
 *  - it never changes amounts, status, payments or journal entries - only the due_date column;
 *  - it refuses to run at all if it finds a row whose due_date is before its date (that is a
 *    different defect and needs a person to look at it).
 *
 * Usage:
 *   node scripts/backfill-due-dates.mjs                 # dry run, prints what it would change
 *   node scripts/backfill-due-dates.mjs --apply         # writes, inside one transaction
 *   node scripts/backfill-due-dates.mjs --apply --company "شركة النيل للتجارة"
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Client } = require('../apps/api/node_modules/pg');

const apply = process.argv.includes('--apply');
const companyFlag = process.argv.indexOf('--company');
const company = companyFlag > -1 ? process.argv[companyFlag + 1] : null;

/** Deterministic terms per customer: even customer number gets 15 days, odd gets 30. */
function termsFor(customerCode) {
  const n = Number(String(customerCode || '').replace(/\D/g, '')) || 0;
  return n % 2 === 0 ? 15 : 30;
}

const client = new Client(process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      user: process.env.DB_USER || 'erp',
      password: process.env.DB_PASS || 'erp_pass',
      database: process.env.DB_NAME || 'erp_db',
    });

const run = async () => {
  await client.connect();
  const params = [];
  let where = `i.due_date = i.date AND i.status <> 'draft'`;
  if (company) { params.push(company); where += ` AND c.name = $${params.length}`; }

  const impossible = await client.query(`SELECT count(*)::int AS n FROM invoices WHERE due_date < date`);
  if (impossible.rows[0].n > 0) {
    console.error(`refusing to run: ${impossible.rows[0].n} invoice(s) already have a due date before their invoice date; that needs a person`);
    process.exit(2);
  }

  const rows = (await client.query(
    `SELECT i.id, i.number, i.date, i.due_date, c.code AS customer_code, co.name AS company_name
     FROM invoices i
     LEFT JOIN customers c ON c.id = i.customer_id
     LEFT JOIN companies co ON co.id = i.company_id
     WHERE ${where}
     ORDER BY i.date`, params,
  )).rows;

  const byCompany = {};
  for (const r of rows) byCompany[r.company_name] = (byCompany[r.company_name] || 0) + 1;
  console.log(`${apply ? 'APPLYING' : 'DRY RUN'}: ${rows.length} invoice(s) have due_date = date`);
  for (const [name, n] of Object.entries(byCompany)) console.log(`  ${name}: ${n}`);
  if (!rows.length) { await client.end(); return; }
  console.log('  first five:', rows.slice(0, 5).map((r) => `${r.number} ${r.date} +${termsFor(r.customer_code)}d`).join(', '));
  if (!apply) { console.log('nothing written (pass --apply to write)'); await client.end(); return; }

  await client.query('BEGIN');
  let changed = 0;
  for (const r of rows) {
    const res = await client.query(
      `UPDATE invoices SET due_date = date + $1::int WHERE id = $2 AND due_date = date`,
      [termsFor(r.customer_code), r.id],
    );
    changed += res.rowCount;
  }
  await client.query('COMMIT');
  console.log(`updated ${changed} invoice(s) in one transaction`);
  await client.end();
};

run().catch(async (e) => { console.error(e.message); try { await client.end(); } catch {} process.exit(1); });
