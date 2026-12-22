import { INestApplicationContext, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Company } from '../modules/companies/company.entity';
import { Product } from '../modules/products/product.entity';
import { Supplier } from '../modules/suppliers/supplier.entity';
import { User } from '../modules/users/user.entity';
import { PurchasesService } from '../modules/purchases/purchases.service';

const KEY = 'demo-purchases-v1';

/**
 * DEMO DATA, and it says so.
 *
 * The base seed only ever created sales, so the purchases dashboard had nothing to show in any
 * period: a reader saw zeros and could not tell "we bought nothing" from "the screen is broken".
 * This adds six purchase invoices over the last 45 days through the real service - so stock, cost,
 * the supplier ledger and the journal are all consistent - with three suppliers and two categories,
 * and pays most of them.
 *
 * It never touches an invoice, a journal entry or a payment that already exists: if the company has
 * any purchase invoice at all, it does nothing.
 */
export async function seedDemoPurchases(app: INestApplicationContext, ds: DataSource, logger: Logger) {
  const done = await ds.query(`SELECT 1 FROM seed_state WHERE key = $1`, [KEY]);
  if (done.length) return;
  const purchases = app.get(PurchasesService);
  const companies = await ds.getRepository(Company).find({ order: { createdAt: 'ASC' }, take: 2 });
  let created = 0;
  const day = (ago: number) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);

  for (const company of companies) {
    const existing = await ds.query(`SELECT count(*)::int AS n FROM purchase_invoices WHERE company_id = $1`, [company.id]);
    if (existing[0].n > 0) continue;
    const manager = await ds.getRepository(User).findOne({ where: { companyId: company.id, isSuperAdmin: false } });
    const products = await ds.getRepository(Product).find({ where: { companyId: company.id }, take: 12, order: { sku: 'ASC' } });
    const suppliers = await ds.getRepository(Supplier).find({ where: { companyId: company.id } });
    if (!manager || !products.length || !suppliers.length) continue;
    const user = { id: manager.id, companyId: company.id, fullName: manager.fullName };

    // Six deliveries across 45 days, each from one supplier, at the product's own cost plus drift.
    for (let i = 0; i < 6; i++) {
      const supplier = suppliers[i % suppliers.length];
      const date = day(42 - i * 7);
      const items = products.slice((i * 2) % products.length, ((i * 2) % products.length) + 4).map((p) => ({
        productId: p.id,
        quantity: 10 + i * 3,
        unitCost: Number((Number(p.cost) * (1 + i * 0.005)).toFixed(2)),
      }));
      try {
        const purchase = await purchases.create(user, { supplierId: supplier.id, date, dueDate: date, supplierRef: `DEMO-${i + 1}`, items } as any);
        await purchases.post(user, purchase.id);
        if (i % 3 !== 2) await purchases.pay(user, { purchaseId: purchase.id, amount: Number(purchase.total), date, paymentMethod: 'bank' } as any);
        created++;
      } catch (e: any) {
        logger.warn(`demo purchases skipped one invoice: ${e.message}`);
      }
    }
  }
  await ds.query(`INSERT INTO seed_state (key) VALUES ($1) ON CONFLICT DO NOTHING`, [KEY]);
  if (created) logger.log(`Demo purchase history committed: ${created} purchase invoices (DEMO DATA, not real purchases)`);
}
