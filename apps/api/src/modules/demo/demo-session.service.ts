import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource, EntityManager } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { Company } from '../companies/company.entity';
import { User } from '../users/user.entity';
import { Role } from '../users/role.entity';
import { Customer } from '../customers/customer.entity';
import { Supplier } from '../suppliers/supplier.entity';
import { Product } from '../products/product.entity';
import { Invoice } from '../invoices/invoice.entity';
import { AccountingService } from '../accounting/accounting.service';
import { InventoryService } from '../inventory/inventory.service';
import { InvoicesService } from '../invoices/invoices.service';
import { PaymentsService } from '../payments/payments.service';
import { PurchasesService } from '../purchases/purchases.service';
import { ReturnsService } from '../returns/returns.module';
import { ALL_PERMISSIONS } from '../../common/constants/permissions';
import { DEMO_HOURS, MAX_INVOICES_PER_DEMO, DEMO_WRITE_CAP_MESSAGE, SEEDING } from './demo.constants';
import { copyTemplate } from './demo-template';

const CUSTOMERS = [
    'Nile Trading', 'Al Amal Est.', 'Knowledge Bookshop', 'Delta Supplies', 'Al Salam Stores',
    'Al Fajr Est.', 'Mansoura Appliances', 'Al Huda Services', 'Zagazig Distribution', 'Tanta Office World',
];
const SUPPLIERS = ['East Import Co.', 'Obour Devices Factory', 'Wholesale Supplies', 'United Trading', 'Ramadan Electronics'];
const PRODUCTS: Array<[string, number]> = [
    ['24 inch monitor', 4200], ['Wireless keyboard', 380], ['Wireless mouse', 210], ['Laser printer', 5600],
    ['Black toner', 640], ['A4 paper (box)', 190], ['1 TB external drive', 1850], ['64 GB flash drive', 260],
    ['HDMI cable', 90], ['Headset', 520], ['Desk lamp', 310], ['Laptop stand', 480],
];

/**
 * A visitor presses one button and gets their own company, seeded, signed in.
 *
 * The isolation is the company id, which every table in this system is already scoped by: a trial
 * company is a normal company row flagged is_demo, with its own chart of accounts, customers,
 * products, invoices, purchases and returns, so no trial row can appear in a real company's books
 * and no real row can appear here. Trial companies expire and are swept, and the visitor's own
 * writes are capped.
 *
 * The word "demo" stays in the code and in the URLs; the visitor never sees it.
 */
@Injectable()
export class DemoSessionService {
    private readonly log = new Logger('DemoSession');

    constructor(
        private readonly ds: DataSource,
        private readonly accounting: AccountingService,
        private readonly inventory: InventoryService,
        private readonly invoices: InvoicesService,
        private readonly payments: PaymentsService,
        private readonly purchases: PurchasesService,
        private readonly returns: ReturnsService,
        private readonly jwt: JwtService,
    ) {}

    /** Deletes the trial companies whose time is up, and any left behind by a failed run. */
    async sweep(): Promise<number> {
        const due = await this.ds.query(
            `SELECT id FROM companies WHERE is_demo = true AND (demo_expires_at IS NULL OR demo_expires_at < now())`,
        );
        for (const row of due) await this.purge(row.id);
        if (due.length) this.log.log(`swept ${due.length} expired trial companies`);
        return due.length;
    }

    /**
     * Deletes one company and everything that belongs to it.
     *
     * The foreign keys into companies are not ON DELETE CASCADE, so a plain delete would fail. The
     * order is worked out from the catalogue instead of a hand-kept list: a table is deleted only
     * once nothing still points at it, and a table that references an owned table without a
     * company_id of its own (invoice lines, journal lines) is deleted through its parent.
     */
    async purge(companyId: string): Promise<void> {
        const owned: string[] = (
            await this.ds.query(
                `SELECT table_name FROM information_schema.columns
                  WHERE table_schema = 'public' AND column_name = 'company_id'`,
            )
        ).map((r: any) => r.table_name);

        const fks: Array<{ child: string; childCol: string; parent: string }> = (
            await this.ds.query(
                `SELECT c.conrelid::regclass::text AS child, a.attname AS "childCol", c.confrelid::regclass::text AS parent
                   FROM pg_constraint c
                   JOIN unnest(c.conkey) WITH ORDINALITY k(attnum, ord) ON true
                   JOIN unnest(c.confkey) WITH ORDINALITY f(attnum, ord) ON f.ord = k.ord
                   JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
                  WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`,
            )
        ).map((r: any) => ({
            child: String(r.child).replace(/^public\./, ''),
            childCol: r.childCol,
            parent: String(r.parent).replace(/^public\./, ''),
        }));

        const ownedSet = new Set(owned);
        const nodes = new Set(owned);
        for (const fk of fks) if (ownedSet.has(fk.parent) && !ownedSet.has(fk.child)) nodes.add(fk.child);

        // A table goes only when nothing that is still to be deleted points at it.
        const deleted = new Set<string>();
        const order: string[] = [];
        let guard = nodes.size + 5;
        while (deleted.size < nodes.size && guard-- > 0) {
            let progressed = false;
            for (const node of nodes) {
                if (deleted.has(node)) continue;
                const stillReferenced = fks.some(
                    (fk) => fk.parent === node && fk.child !== node && nodes.has(fk.child) && !deleted.has(fk.child),
                );
                if (!stillReferenced) {
                    deleted.add(node);
                    order.push(node);
                    progressed = true;
                }
            }
            if (!progressed) break;
        }

        await this.ds.transaction(async (m) => {
            for (const node of order) {
                if (ownedSet.has(node)) {
                    await m.query(`DELETE FROM "${node}" WHERE company_id = $1`, [companyId]);
                    continue;
                }
                for (const fk of fks.filter((f) => f.child === node && ownedSet.has(f.parent))) {
                    await m.query(
                        `DELETE FROM "${node}" n WHERE EXISTS (
                             SELECT 1 FROM "${fk.parent}" p WHERE p.id = n."${fk.childCol}" AND p.company_id = $1)`,
                        [companyId],
                    );
                }
            }
            await m.query(`DELETE FROM companies WHERE id = $1`, [companyId]);
        });
    }

    /**
     * The template company, built once and copied for every visitor. One builder at a time: the
     * advisory lock is held for the length of the seed, so two visitors arriving together do not
     * both seed it.
     */
    private async ensureTemplate(): Promise<string> {
        // The migration creates it on a deployment; a test database built by synchronize has no
        // migrations, so the table is created here too rather than assumed.
        await this.ds.query(`CREATE TABLE IF NOT EXISTS demo_template (
            id text PRIMARY KEY,
            company_id uuid NOT NULL,
            built_at timestamptz NOT NULL DEFAULT now()
        )`);
        const found = await this.ds.query(`SELECT company_id FROM demo_template WHERE id = 'default'`);
        if (found[0]?.company_id) return found[0].company_id;
        await this.ds.query(`SELECT pg_advisory_lock(918273645)`);
        try {
            const again = await this.ds.query(`SELECT company_id FROM demo_template WHERE id = 'default'`);
            if (again[0]?.company_id) return again[0].company_id;
            const template = await this.ds.getRepository(Company).save(
                this.ds.getRepository(Company).create({
                    name: 'Trial template',
                    legalName: 'Trial template',
                    currency: 'EGP',
                    taxRate: 14,
                    isActive: true,
                }),
            );
            await this.seed(this.ds.manager, template, 'tpl');
            await this.ds.query(
                `INSERT INTO demo_template (id, company_id) VALUES ('default', $1)
                 ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, built_at = now()`,
                [template.id],
            );
            this.log.log(`trial template built: ${template.id}`);
            return template.id;
        } finally {
            await this.ds.query(`SELECT pg_advisory_unlock(918273645)`);
        }
    }

    async create() {
        await this.sweep();
        const templateId = await this.ensureTemplate();
        const code = randomBytes(3).toString('hex');
        const company = await this.ds.getRepository(Company).save(
            this.ds.getRepository(Company).create({
                name: `Cairo Office Supplies ${code.toUpperCase()}`,
                legalName: `Cairo Office Supplies ${code.toUpperCase()}`,
                currency: 'EGP',
                taxRate: 14,
                isActive: true,
                isDemo: true,
                demoExpiresAt: new Date(Date.now() + DEMO_HOURS * 3600 * 1000),
            }),
        );

        // While the seed runs, the cap must not apply to the seed's own invoices: the baseline it
        // counts against is only known at the end. A sentinel keeps the cap out of the way, and the
        // real count replaces it when the month is in place.
        await this.ds.query(`UPDATE companies SET demo_seeded_invoices = $2 WHERE id = $1`, [company.id, SEEDING]);

        let user: { id: string; email: string; fullName: string; roleId: string };
        try {
            // One transaction, so a half-copied session is never visible to a reader.
            await this.ds.transaction(async (m) => {
                await copyTemplate(m, templateId, company.id);
            });
            const [{ n }] = await this.ds.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [company.id]);
            await this.ds.query(`UPDATE companies SET demo_seeded_invoices = $2 WHERE id = $1`, [company.id, n]);
            const [manager] = await this.ds.query(
                `SELECT id, email, full_name AS "fullName", role_id AS "roleId"
                   FROM users WHERE company_id = $1 ORDER BY created_at LIMIT 1`,
                [company.id],
            );
            if (!manager) throw new Error('the copied session has no user');
            user = manager;
        } catch (error) {
            this.log.error(`trial copy failed: ${(error as any)?.message || error}`);
            await this.purge(company.id).catch(() => undefined);
            throw error;
        }

        const token = this.jwt.sign({ sub: user.id, email: user.email });
        return {
            accessToken: token,
            user: { id: user.id, email: user.email, fullName: user.fullName, roleId: user.roleId, companyId: company.id },
            company: { id: company.id, name: company.name },
            expiresAt: company.demoExpiresAt,
        };
    }

    /** Clears the visitor's play and hands back a fresh session with the same shape. */
    async reset(user: { companyId: string }) {
        const company = await this.ds.getRepository(Company).findOneBy({ id: user.companyId });
        if (!company || !company.isDemo) throw new BadRequestException('This session is not a trial session');
        await this.purge(company.id);
        return this.create();
    }

    /**
     * The write cap, counted from the rows themselves rather than a counter that can drift, and
     * measured against what the seed left behind so the visitor gets their full allowance.
     */
    async assertCanWrite(companyId: string) {
        const rows = await this.ds.query(`SELECT is_demo, demo_seeded_invoices FROM companies WHERE id = $1`, [companyId]);
        if (!rows[0]?.is_demo) return;
        const [{ n }] = await this.ds.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [companyId]);
        if (n >= Number(rows[0].demo_seeded_invoices || 0) + MAX_INVOICES_PER_DEMO) throw new BadRequestException(DEMO_WRITE_CAP_MESSAGE);
    }

    private dayKey(daysAgo: number): string {
        const d = new Date();
        d.setDate(d.getDate() - daysAgo);
        return d.toISOString().slice(0, 10);
    }

    private async seed(m: EntityManager, company: Company, code: string) {
        await this.accounting.seedChartOfAccounts(company.id, m);

        const role = await m.save(Role, m.create(Role, { companyId: company.id, name: 'Company manager', permissions: ALL_PERMISSIONS, isSystem: true }));
        const user = await m.save(User, m.create(User, {
            companyId: company.id,
            email: `visitor.${code}@trial.local`,
            passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 10),
            fullName: 'Nour Adel',
            roleId: role.id,
        } as any));

        const customers = await m.save(Customer, CUSTOMERS.map((name, i) => m.create(Customer, {
            companyId: company.id, code: `CUST-${String(i + 1).padStart(4, '0')}`, name, phone: `0100${String(1000000 + i)}`, address: 'Cairo',
        } as any)));
        const suppliers = await m.save(Supplier, SUPPLIERS.map((name, i) => m.create(Supplier, {
            companyId: company.id, code: `SUP-${String(i + 1).padStart(4, '0')}`, name, phone: `0111${String(2000000 + i)}`, address: 'Cairo',
        } as any)));

        const products: Product[] = [];
        for (let i = 0; i < PRODUCTS.length; i++) {
            const [name, cost] = PRODUCTS[i];
            const p = await m.save(Product, m.create(Product, {
                companyId: company.id, sku: `SKU-${String(i + 1).padStart(4, '0')}`, name,
                unit: 'piece', price: Math.round(cost * 1.35), cost, taxRate: 14, reorderLevel: 5, isActive: true,
            } as any));
            products.push(p);
            await this.inventory.move(m, { companyId: company.id, productId: p.id, qty: 40, unitCost: cost, type: 'opening', refType: 'product', refId: p.id, date: this.dayKey(30), note: 'Opening balance' } as any);
        }

        const u = { id: user.id, companyId: company.id, fullName: user.fullName } as any;

        // Stock coming in from the three main suppliers, posted, so the payables screen has balances.
        for (let i = 0; i < 3; i++) {
            const purchase = await this.purchases.create(u, {
                supplierId: suppliers[i].id,
                date: this.dayKey(24 - i * 6),
                dueDate: this.dayKey(-6 - i * 5),
                items: [
                    { productId: products[i * 2].id, quantity: 20, unitCost: Number(products[i * 2].cost) },
                    { productId: products[i * 2 + 1].id, quantity: 15, unitCost: Number(products[i * 2 + 1].cost) },
                ],
            } as any);
            await this.purchases.post(u, purchase.id);
        }

        // A month of trading: quiet on Fridays, a normal working day otherwise, a little heavier
        // midweek. Every day gets its own invoice so the chart reads like a business rather than a
        // single spike.
        const created: Invoice[] = [];
        for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
            const date = this.dayKey(daysAgo);
            const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 5 = Friday, 6 = Saturday
            const count = dow === 5 ? 0 : dow === 3 ? 2 : 1;
            for (let k = 0; k < count; k++) {
                const customer = customers[(created.length * 3 + k) % customers.length];
                const product = products[(created.length + k * 2) % products.length];
                const inv = await this.invoices.create(u, {
                    customerId: customer.id,
                    date,
                    dueDate: date,
                    items: [{ productId: product.id, quantity: 1 + ((created.length + k) % 3), unitPrice: Number(product.price) }],
                } as any);
                await this.invoices.post(u, inv.id);
                created.push(inv);
            }
        }

        // Collections: a third paid in full, a third part paid, a third still open, so the ageing
        // and the collection rate have something to say.
        for (let i = 0; i < created.length; i++) {
            const inv = created[i];
            const total = Number(inv.total);
            if (i % 3 === 0) {
                await this.payments.create(u, { invoiceId: inv.id, date: inv.date, amount: total, paymentMethod: 'cash' } as any);
            } else if (i % 3 === 1) {
                await this.payments.create(u, { invoiceId: inv.id, date: inv.date, amount: Math.round(total * 0.4 * 100) / 100, paymentMethod: 'bank' } as any);
            }
        }

        // A few returns, so the returns screen is not empty and the net figures account for them.
        for (let i = 0; i < 3; i++) {
            const inv = created[i * 4];
            const lines = await m.query(`SELECT id FROM invoice_items WHERE invoice_id = $1 ORDER BY id LIMIT 1`, [inv.id]);
            if (!lines.length) continue;
            await this.returns.create(u, {
                invoiceId: inv.id,
                date: inv.date,
                reason: ['Damaged on delivery', 'Wrong item shipped', 'Customer changed order'][i],
                refundMethod: 'cash',
                items: [{ invoiceItemId: lines[0].id, quantity: 1 }],
            } as any);
        }

        await m.query(`UPDATE companies SET demo_seeded_invoices = $2 WHERE id = $1`, [company.id, created.length]);
        return user;
    }
}
