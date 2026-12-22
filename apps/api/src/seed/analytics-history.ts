import { INestApplicationContext, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Company } from '../modules/companies/company.entity';
import { Customer } from '../modules/customers/customer.entity';
import { Product } from '../modules/products/product.entity';
import { Supplier } from '../modules/suppliers/supplier.entity';
import { User } from '../modules/users/user.entity';
import { Invoice } from '../modules/invoices/invoice.entity';
import { InvoicesService } from '../modules/invoices/invoices.service';
import { PaymentsService } from '../modules/payments/payments.service';
import { PurchasesService } from '../modules/purchases/purchases.service';
import { ReturnsService } from '../modules/returns/returns.module';

const KEY = 'analytics-history-v1';

/**
 * TEST DATA, NOT REAL BUSINESS DATA.
 *
 * The base seed produces about forty invoices over the last month: enough to prove the ERP works,
 * not enough to forecast anything honestly. This seed adds a documented eighteen-month history so
 * the analytics layer has something real to measure:
 *
 *  - a weekly pattern (Thursday peak, Friday dip - the Egyptian weekend),
 *  - a monthly seasonal factor (a lift in the months before Ramadan and at year end),
 *  - a slow upward trend, so a trend model has a trend to find,
 *  - four deliberate outlier days (two spikes, two dead days) so anomaly detection has something
 *    to flag that is genuinely unusual,
 *  - three customer payment profiles (fast, normal, slow), so late-payment analysis has both
 *    classes and a real base rate,
 *  - purchases every two months so stock never goes negative and the books stay balanced,
 *  - a handful of master-data defects (duplicate name, missing phone, missing category, zero
 *    reorder level, zero credit limit on a customer with an open balance) so the data-quality
 *    report has findings a user can actually approve and fix.
 *
 * Everything goes through the real services (posting, payments, returns), so the double-entry
 * books, stock and audit log stay consistent. It only runs when SEED_ANALYTICS_HISTORY=true, so
 * the existing test suite keeps its small, deterministic dataset.
 */
export async function seedAnalyticsHistory(app: INestApplicationContext, ds: DataSource, logger: Logger) {
  // Explicit only, and it has to be: eighteen months of history is roughly a thousand invoices and
  // several hundred payments through the real services, which does not fit in a serverless boot. On
  // staging it silently did nothing because the function was killed before the first commit, so the
  // honest way to load it is a one-off run against the database:
  //
  //   SEED_ANALYTICS_HISTORY=true DATABASE_URL=... node apps/api/dist/seed/seed.js
  //
  // The run is resumable per company: a company that already has invoices older than 45 days is
  // skipped, so an interrupted run can simply be repeated.
  if (String(process.env.SEED_ANALYTICS_HISTORY || '').toLowerCase() !== 'true') {
    logger.log('Analytics history seed skipped (set SEED_ANALYTICS_HISTORY=true and run it as a one-off job)');
    return;
  }
  const done = await ds.query(`SELECT 1 FROM seed_state WHERE key = $1`, [KEY]);
  if (done.length) return;

  const invoices = app.get(InvoicesService);
  const payments = app.get(PaymentsService);
  const purchases = app.get(PurchasesService);
  const returns = app.get(ReturnsService);

  const companies = await ds.getRepository(Company).find({ order: { createdAt: 'ASC' }, take: 2 });
  const today = new Date();
  const day = (offsetDays: number) => new Date(today.valueOf() - offsetDays * 86400000).toISOString().slice(0, 10);
  const WEEKDAY = [1.0, 0.95, 0.9, 1.05, 1.3, 0.7, 1.1]; // Sunday..Saturday
  const MONTH_FACTOR: Record<number, number> = { 1: 1.0, 2: 0.95, 3: 1.15, 4: 1.2, 5: 1.05, 6: 0.9, 7: 1.1, 8: 0.95, 9: 1.0, 10: 1.05, 11: 1.1, 12: 1.25 };
  const OUTLIER_DAYS = new Set([120, 121, 300, 301]); // two spikes, two dead days, relative to today
  let created = 0;
  let paidCount = 0;

  for (const [companyIndex, company] of companies.entries()) {
    const existing = await ds.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1 AND date < $2`, [company.id, day(45)]);
    if (existing[0].n > 0) {
      logger.log(`Analytics history: ${company.name} already has older invoices, skipping`);
      continue;
    }
    const manager = await ds.getRepository(User).findOne({ where: { companyId: company.id, isSuperAdmin: false } });
    if (!manager) continue;
    const user = { id: manager.id, companyId: company.id, fullName: manager.fullName };
    const customers = await ds.getRepository(Customer).find({ where: { companyId: company.id }, take: 25, order: { code: 'ASC' } });
    const products = await ds.getRepository(Product).find({ where: { companyId: company.id }, take: 30, order: { sku: 'ASC' } });
    const suppliers = await ds.getRepository(Supplier).find({ where: { companyId: company.id } });
    if (!customers.length || !products.length || !suppliers.length) continue;

    // Deterministic per company: the same seed always produces the same history.
    let rnd = mulberry(1234 + companyIndex * 77);
    const pick = <T>(list: T[]): T => list[Math.floor(rnd() * list.length)];

    // 1. Stock in, every two months, through a real purchase invoice: the books stay balanced and
    //    the purchase dashboards have real rows.
    for (let block = 18; block >= 1; block -= 2) {
      const date = day(block * 30 - 1);
      const items = products.map((p) => ({ productId: p.id, quantity: 25 + Math.floor(rnd() * 10), unitCost: Number((Number(p.cost) * (1 + (18 - block) * 0.004)).toFixed(2)) }));
      try {
        const purchase = await purchases.create(user, { supplierId: pick(suppliers).id, date, dueDate: date, items } as any);
        await purchases.post(user, purchase.id);
        if (rnd() < 0.7) await purchases.pay(user, { purchaseId: purchase.id, amount: Number(purchase.total) * (rnd() < 0.6 ? 1 : 0.5), date, paymentMethod: 'bank' } as any);
      } catch (e: any) {
        logger.warn(`analytics history purchase skipped: ${e.message}`);
      }
    }

    // 2. Eighteen months of sales.
    for (let offset = 540; offset >= 1; offset--) {
      const date = day(offset);
      const d = new Date(`${date}T00:00:00Z`);
      const weekday = WEEKDAY[d.getUTCDay()];
      const monthFactor = MONTH_FACTOR[d.getUTCMonth() + 1] ?? 1;
      const trend = 1 + (540 - offset) * 0.0009;
      let orders = Math.round((companyIndex === 0 ? 1.15 : 0.7) * weekday * monthFactor * trend);
      if (OUTLIER_DAYS.has(offset)) orders = OUTLIER_DAYS.has(offset) && offset % 2 === 0 ? 6 : 0;
      if (rnd() < 0.12) orders += 1;
      for (let n = 0; n < orders; n++) {
        const customer = pick(customers);
        const lineCount = 1 + Math.floor(rnd() * 3);
        const chosen = new Map<string, number>();
        for (let l = 0; l < lineCount; l++) {
          const product = pick(products);
          chosen.set(product.id, (chosen.get(product.id) || 0) + 1 + Math.floor(rnd() * 4));
        }
        const items = [...chosen.entries()].map(([productId, quantity]) => ({ productId, quantity, discountAmount: rnd() < 0.15 ? 10 : 0 }));
        const terms = rnd() < 0.5 ? 15 : 30;
        const dueDate = new Date(d.valueOf() + terms * 86400000).toISOString().slice(0, 10);
        try {
          const invoice = await invoices.create(user, { customerId: customer.id, date, dueDate, items } as any);
          const posted = await invoices.post(user, invoice.id);
          created++;
          if (created % 100 === 0) logger.log(`analytics history: ${created} invoices written for ${company.name}`);
          // Payment behaviour: fast payers within a week, normal inside the terms, slow ones well past them.
          const profile = customerProfile(customer.code);
          const roll = rnd();
          const payDate = new Date(d.valueOf() + (profile + Math.floor(rnd() * 12)) * 86400000).toISOString().slice(0, 10);
          const shouldPay = roll < (offset > 90 ? 0.9 : 0.65);
          if (shouldPay && payDate <= day(0)) {
            const amount = roll < 0.55 ? Number(posted.total) : Math.round(Number(posted.total) * 0.5 * 100) / 100;
            await payments.create(user, { invoiceId: invoice.id, amount, date: payDate, paymentMethod: rnd() < 0.5 ? 'cash' : 'bank' } as any);
            paidCount++;
          }
          // A few credit notes, so returns are not always zero in the analytics.
          if (rnd() < 0.015) {
            const full = await invoices.findOne(company.id, invoice.id);
            const line = full.items[0];
            try {
              await returns.create(user, { invoiceId: invoice.id, date: day(Math.max(0, offset - 3)), reason: 'مرتجع تجريبي', items: [{ invoiceItemId: line.id, quantity: Math.min(1, Number(line.quantity)) }] } as any);
            } catch {
              /* a return that the rules refuse is a valid outcome, not a seed failure */
            }
          }
        } catch (e: any) {
          if (created < 5) logger.warn(`analytics history invoice skipped: ${e.message}`);
        }
      }
    }

    // 3. Master-data defects a user can see and fix from the data-quality screen.
    const dirty = await ds.getRepository(Customer).findOne({ where: { companyId: company.id, code: customers[0].code } });
    if (dirty) {
      await ds.query(`INSERT INTO customers (company_id, code, name, phone, email, credit_limit, is_active)
                      VALUES ($1, $2, $3, NULL, NULL, 0, true) ON CONFLICT DO NOTHING`,
        [company.id, `CUST-DQ-${companyIndex + 1}`, `${dirty.name}   `]);
      await ds.query(`UPDATE products SET category = '' WHERE id = $1`, [products[0].id]);
      await ds.query(`UPDATE products SET reorder_level = 0 WHERE id = $1`, [products[1].id]);
    }
    const openCustomer = await ds.query(
      `SELECT customer_id FROM invoices WHERE company_id = $1 AND status IN ('posted','partially_paid') GROUP BY customer_id LIMIT 1`,
      [company.id],
    );
    if (openCustomer.length) await ds.query(`UPDATE customers SET credit_limit = 0 WHERE id = $1`, [openCustomer[0].customer_id]);
    // One draft dated in the future: a report that shows tomorrow's sales is a report to fix.
    try {
      await invoices.create(user, { customerId: customers[1].id, date: day(-5), items: [{ productId: products[2].id, quantity: 1 }] } as any);
    } catch {
      /* ignore */
    }
    logger.log(`Analytics history: ${company.name} seeded (${created} invoices so far, ${paidCount} payments)`);
  }

  await ds.query(`INSERT INTO seed_state (key) VALUES ($1) ON CONFLICT DO NOTHING`, [KEY]);
  logger.log(`Analytics history committed: ${created} invoices, ${paidCount} payments. This is TEST DATA with a documented pattern.`);
}

/** Small deterministic PRNG, so a seed run is reproducible. */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Payment delay in days by customer code, so three behaviours are visible in the data. */
function customerProfile(code: string): number {
  const n = Number(String(code).replace(/\D/g, '')) || 0;
  if (n % 5 === 0) return 45; // slow payer
  if (n % 3 === 0) return 20; // pays around the due date
  return 4; // fast payer
}

export const __analyticsHistoryKey = KEY;
