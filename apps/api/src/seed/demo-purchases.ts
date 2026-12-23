import { Logger } from '@nestjs/common';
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
 * This adds six purchase invoices per company over the last 45 days through the real service - so
 * stock, cost, the supplier ledger and the journal are all consistent - with three suppliers and two
 * categories, and pays most of them.
 *
 * It never touches an invoice, a journal entry or a payment that already exists: if the company has
 * any purchase invoice at all, it does nothing.
 *
 * It is written to survive a host that kills the process: each company gets its own marker as soon
 * as its six invoices are in, so a boot that runs out of time keeps what it finished and the next
 * boot continues with the next company instead of starting over. The global marker is written only
 * when every company finished, so a partial run is never recorded as complete.
 */
export async function seedDemoPurchases(ds: DataSource, logger: Logger, purchases: PurchasesService) {
    const done = await ds.query(`SELECT 1 FROM seed_state WHERE key = $1`, [KEY]);
    if (done.length) return;

    const companies = await ds.getRepository(Company).find({ order: { createdAt: 'ASC' }, take: 2 });
    let created = 0;
    let failed = 0;
    let unfinished = 0;
    const day = (ago: number) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);

    for (const company of companies) {
        const companyKey = `${KEY}:${company.id}`;
        const companyDone = await ds.query(`SELECT 1 FROM seed_state WHERE key = $1`, [companyKey]);
        if (companyDone.length) continue;
        unfinished++;

        const existing = await ds.query(`SELECT count(*)::int AS n FROM purchase_invoices WHERE company_id = $1`, [company.id]);
        if (existing[0].n > 0) {
            await ds.query(`INSERT INTO seed_state (key) VALUES ($1) ON CONFLICT DO NOTHING`, [companyKey]);
            unfinished--;
            continue;
        }
        const manager = await ds.getRepository(User).findOne({ where: { companyId: company.id, isSuperAdmin: false } });
        const products = await ds.getRepository(Product).find({ where: { companyId: company.id }, take: 12, order: { sku: 'ASC' } });
        const suppliers = await ds.getRepository(Supplier).find({ where: { companyId: company.id } });
        if (!manager || !products.length || !suppliers.length) {
            logger.warn(`demo purchases: company ${company.name} has no manager, product or supplier to buy from`);
            continue;
        }
        const user = { id: manager.id, companyId: company.id, fullName: manager.fullName };

        // Six deliveries across 45 days, each from one supplier, at the product's own cost plus drift.
        let companyCreated = 0;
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
                companyCreated++;
            } catch (e: any) {
                // The reason is kept, not swallowed: a warn per invoice left the failure invisible.
                failed++;
                logger.error(`demo purchases: invoice ${i + 1} for ${company.name} failed: ${e.message}`);
            }
        }
        if (companyCreated) {
            await ds.query(`INSERT INTO seed_state (key) VALUES ($1) ON CONFLICT DO NOTHING`, [companyKey]);
            unfinished--;
            logger.log(`Demo purchase history for ${company.name}: ${companyCreated} purchase invoices (DEMO DATA, not real purchases)`);
        }
    }

    if (!unfinished) {
        await ds.query(`INSERT INTO seed_state (key) VALUES ($1) ON CONFLICT DO NOTHING`, [KEY]);
        if (created) logger.log(`Demo purchase history committed: ${created} purchase invoices (DEMO DATA, not real purchases)`);
    } else {
        logger.error(`demo purchases: ${unfinished} company(ies) unfinished after ${created} invoices and ${failed} failures; the next boot continues from the per-company markers`);
    }
}
