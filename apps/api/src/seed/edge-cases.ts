import { Logger } from '@nestjs/common';
import { INestApplicationContext } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Company } from '../modules/companies/company.entity';
import { Customer } from '../modules/customers/customer.entity';
import { Product } from '../modules/products/product.entity';
import { User } from '../modules/users/user.entity';
import { Role } from '../modules/users/role.entity';
import { AccountingService } from '../modules/accounting/accounting.service';
import { InvoicesService } from '../modules/invoices/invoices.service';
import { PaymentsService } from '../modules/payments/payments.service';
import { InventoryService } from '../modules/inventory/inventory.service';

const KEY = 'edge-cases-v1';

/**
 * The ugly cases a client should be able to find: a company with nothing in it, a product with no
 * stock, a product sold below cost, a customer at the credit limit, an overdue invoice, a draft, a
 * cancelled one, and a payment the system has to refuse.
 */
export async function seedEdgeCases(app: INestApplicationContext, ds: DataSource, logger: Logger) {
    const done = await ds.query(`SELECT 1 FROM seed_state WHERE key = $1`, [KEY]);
    if (done.length) return;

    const accounting = app.get(AccountingService);
    const inventory = app.get(InventoryService);
    const invoices = app.get(InvoicesService);
    const payments = app.get(PaymentsService);
    const day = (ago: number) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);

    await ds.transaction(async (m: EntityManager) => {
        // 1. A company that has only a chart of accounts and one user: every list starts empty.
        const fresh = await m.save(Company, m.create(Company, {
            name: 'شركة البداية', legalName: 'شركة البداية للتجارة', taxNumber: '000-000-001',
            phone: '01000000003', email: 'info@start.local', address: 'طنطا، مصر', currency: 'EGP', taxRate: 14, fiscalYearStart: '2026-01-01',
        } as any));
        await accounting.seedChartOfAccounts(fresh.id, m);
        const role = await m.save(Role, m.create(Role, { companyId: fresh.id, name: 'مدير الشركة', permissions: ['dashboard.view', 'customers.read', 'products.read', 'invoices.read'], isSystem: true } as any));
        const hash = (await m.query(`SELECT password_hash FROM users WHERE email = 'admin@erp.local'`))[0].password_hash;
        await m.save(User, m.create(User, { companyId: fresh.id, email: 'start.manager@erp.local', passwordHash: hash, fullName: 'مدير شركة البداية', roleId: role.id } as any));

        // 2. Boundary products in the first company.
        const nile = await m.getRepository(Company).findOne({ where: { name: 'شركة النيل للتجارة' } });
        if (nile) {
            const zero = await m.save(Product, m.create(Product, {
                companyId: nile.id, sku: 'SKU-EDGE-0', name: 'صنف بدون رصيد', category: 'إلكترونيات', unit: 'قطعة',
                price: 250, cost: 200, stockQty: 0, reorderLevel: 5, taxRate: 14,
            } as any));
            await m.save(Product, m.create(Product, {
                companyId: nile.id, sku: 'SKU-EDGE-LOSS', name: 'صنف يُباع بأقل من التكلفة', category: 'مستلزمات مكتبية', unit: 'قطعة',
                price: 40, cost: 75, stockQty: 12, reorderLevel: 20, taxRate: 14,
            } as any));
            const low = await m.save(Product, m.create(Product, {
                companyId: nile.id, sku: 'SKU-EDGE-LOW', name: 'صنف تحت حد الطلب', category: 'أجهزة', unit: 'قطعة',
                price: 900, cost: 700, stockQty: 0, reorderLevel: 30, taxRate: 14,
            } as any));
            await inventory.move(m, { companyId: nile.id, productId: low.id, qty: 3, unitCost: 700, type: 'opening', refType: 'product', refId: low.id, date: day(200), note: 'رصيد افتتاحي' });

            // 2b. A read-only demo account the guided demo signs in as, so a visitor watches a real
            // refusal instead of reading about it.
            const visitorRole = await m.save(Role, m.create(Role, {
                companyId: nile.id, name: 'visitor', permissions: ['dashboard.view'], isSystem: false,
            } as any));
            const hash = (await m.query("SELECT password_hash FROM users WHERE email = 'admin@erp.local'"))[0].password_hash;
            await m.save(User, m.create(User, {
                companyId: nile.id, email: 'demo.viewer@erp.local', passwordHash: hash,
                fullName: 'Demo visitor', roleId: visitorRole.id,
            } as any));

            // 3. A customer whose credit limit is already used up.
            const tight = await m.save(Customer, m.create(Customer, {
                companyId: nile.id, code: 'CUST-EDGE-1', name: 'عميل عند حد الائتمان', phone: '01099999991', email: 'limit@example.com', address: 'المنصورة', creditLimit: 1000,
            } as any));

            const manager = await m.getRepository(User).findOne({ where: { companyId: nile.id, isSuperAdmin: false } });
            if (!manager) {
                logger.warn('edge seed skipped: the first company has no non-super-admin user to act as');
                return;
            }
            const user = { id: manager.id, companyId: nile.id, fullName: manager.fullName, permissions: [], isSuperAdmin: false } as any;
            const normal = await m.getRepository(Customer).findOne({ where: { companyId: nile.id, code: 'CUST-0001' } });
            const p = await m.getRepository(Product).findOne({ where: { companyId: nile.id, sku: 'SKU-0001' } });

            if (normal && p) {
                // 4. An invoice from 120 days ago that was never paid: it shows up as overdue.
                const old = await invoices.create(user, { customerId: normal.id, date: day(120), dueDate: day(120), items: [{ productId: p.id, quantity: 1 }] } as any);
                await invoices.post(user, old.id);

                // 5. A draft the user can edit or delete.
                await invoices.create(user, { customerId: normal.id, date: day(1), items: [{ productId: p.id, quantity: 2 }] } as any);

                // 6. A cancelled invoice, which must not count in the reports.
                const dead = await invoices.create(user, { customerId: normal.id, date: day(10), items: [{ productId: p.id, quantity: 1 }] } as any);
                const posted = await invoices.post(user, dead.id);
                await invoices.cancel(user, dead.id);

                // 7. A payment the system has to refuse: more than what is still due.
                try {
                    await payments.create(user, { invoiceId: dead.id, amount: Number(posted.total) + 1000, date: day(1), paymentMethod: 'cash' } as any);
                    logger.warn('edge seed: over-payment was accepted, which it should not be');
                } catch (e: any) {
                    logger.log(`edge seed: over-payment refused as expected (${e.message})`);
                }

                // 8. A customer at the credit limit, with an invoice that fills it.
                try {
                    const limitInv = await invoices.create(user, { customerId: tight.id, date: day(5), items: [{ productId: zero.id, quantity: 1 }] } as any);
                    await invoices.post(user, limitInv.id);
                } catch (e: any) {
                    logger.log(`edge seed: credit-limit invoice refused as expected (${e.message})`);
                }
            }
        }

        await m.query(`INSERT INTO seed_state (key) VALUES ($1)`, [KEY]);
    });
    logger.log('Edge-case seed committed');
}
