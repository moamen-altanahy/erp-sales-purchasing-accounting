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
 * The demo visitor is read-only, but it has to be able to open the screens the demo exists to show.
 * It reads the analytics layer, including the financial statements, and writes nothing: approvals stay
 * behind reports.approve, which this role never holds. Kept as one list so the role a fresh database gets and the role an existing
 * database is brought up to can never drift apart.
 */
const VISITOR_PERMISSIONS = [
    'dashboard.view',
    // every business surface, read only
    'customers.read',
    'suppliers.read',
    'products.read',
    'invoices.read',
    'purchases.read',
    'returns.read',
    'payments.read',
    'inventory.read',
    'accounts.read',
    'entries.read',
    'reports.sales',
    // reading the financial statements, but never approving anything: see reports.approve below
    'reports.finance',
];
// Deliberately absent: every *.write, invoices.post, purchases.post, entries.post, reports.approve,
// backup.manage, and the admin surfaces (companies.read, users.read, roles.read, audit.read). A
// visitor reads the system, including the financial statements; it never changes anything, never
// approves a fix, and never sees who else uses it.

/**
 * Brings an existing database's visitor role up to VISITOR_PERMISSIONS. The edge-case seed itself
 * only ever runs once, so without this a deployed database would keep the old role forever and the
 * demo would stay shut. Idempotent: it adds what is missing and never removes what is there.
 */
async function ensureVisitorRole(ds: DataSource, logger: Logger) {
    // Approving a fix moved from reports.finance to reports.approve, so every existing role that could
    // approve before must keep that ability. The visitor is skipped: it never had it, and it must not
    // gain it by this backfill.
    const financeRoles = await ds.query(
        `SELECT id, name, permissions FROM roles WHERE permissions LIKE '%reports.finance%' AND name <> 'visitor'`,
    );
    for (const role of financeRoles) {
        const perms = String(role.permissions || '').split(',').map((s: string) => s.trim()).filter(Boolean);
        if (perms.includes('reports.approve')) continue;
        await ds.query(`UPDATE roles SET permissions = $1 WHERE id = $2`, [[...perms, 'reports.approve'].join(','), role.id]);
        logger.log(`role "${role.name}": added reports.approve`);
    }

    const rows = await ds.query(
        `SELECT r.id, r.permissions FROM roles r JOIN companies c ON c.id = r.company_id
         WHERE r.name = 'visitor' AND c.name LIKE '%النيل%' LIMIT 1`,
    );
    if (!rows.length) return;
    const current = String(rows[0].permissions || '')
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);
    const missing = VISITOR_PERMISSIONS.filter((p) => !current.includes(p));
    if (!missing.length) return;
    await ds.query(`UPDATE roles SET permissions = $1 WHERE id = $2`, [[...current, ...missing].join(','), rows[0].id]);
    logger.log(`visitor role: added ${missing.join(', ')}`);
}

/**
 * The ugly cases a client should be able to find: a company with nothing in it, a product with no
 * stock, a product sold below cost, a customer at the credit limit, an overdue invoice, a draft, a
 * cancelled one, and a payment the system has to refuse.
 */
export async function seedEdgeCases(app: INestApplicationContext, ds: DataSource, logger: Logger) {
    // Runs every boot, before the one-time guard: an already seeded database still has to pick up a
    // change to what the demo account may read.
    await ensureVisitorRole(ds, logger);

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

            // 2b. The read-only demo account the sign-in page prefills. It reads the analytics layer
            // and writes nothing: a visitor sees real numbers, and every approval is still refused.
            const visitorRole = await m.save(Role, m.create(Role, {
                companyId: nile.id, name: 'visitor', permissions: VISITOR_PERMISSIONS, isSystem: false,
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
