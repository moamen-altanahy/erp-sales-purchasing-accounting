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
import { ALL_PERMISSIONS } from '../../common/constants/permissions';
import { DEMO_HOURS, MAX_INVOICES_PER_DEMO, DEMO_WRITE_CAP_MESSAGE } from './demo.constants';

const CUSTOMERS = ['Nile Trading', 'Al Amal Est.', 'Knowledge Bookshop', 'Delta Supplies', 'Al Salam Stores', 'Al Fajr Est.', 'Mansoura Appliances', 'Al Huda Services'];
const SUPPLIERS = ['East Import Co.', 'Obour Devices Factory', 'Wholesale Supplies', 'United Trading', 'Ramadan Electronics'];
const PRODUCTS: Array<[string, number]> = [
    ['24 inch monitor', 4200], ['Wireless keyboard', 380], ['Wireless mouse', 210], ['Laser printer', 5600],
    ['Black toner', 640], ['A4 paper (box)', 190], ['1 TB external drive', 1850], ['64 GB flash drive', 260],
    ['HDMI cable', 90], ['Headset', 520],
];

/**
 * A visitor presses one button and gets their own company, seeded, signed in.
 *
 * The isolation is the company id, which every table in this system is already scoped by: a demo
 * company is a normal company row flagged is_demo, with its own chart of accounts, customers,
 * products and invoices, so no demo row can appear in a real company's books and no real row can
 * appear here. Demo companies expire and are swept, and writes inside one are capped.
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
        private readonly jwt: JwtService,
    ) {}

    /** Deletes the demo companies whose time is up, and any left behind by a failed run. */
    async sweep(): Promise<number> {
        const due = await this.ds.query(
            `SELECT id FROM companies WHERE is_demo = true AND (demo_expires_at IS NULL OR demo_expires_at < now())`,
        );
        for (const row of due) await this.purge(row.id);
        if (due.length) this.log.log(`swept ${due.length} expired demo companies`);
        return due.length;
    }

    /**
     * Deletes one company and everything that belongs to it.
     *
     * The foreign keys into companies are not ON DELETE CASCADE, so a plain delete would fail.
     * The order is worked out from the catalogue instead of a hand-kept list: every table that
     * carries company_id is a child of companies, and a table that references one of those without
     * a company_id of its own (invoice lines, journal lines) is deleted through its parent.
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
        ).map((r: any) => ({ child: r.child.replace(/^public\./, ''), childCol: r.childCol, parent: r.parent.replace(/^public\./, '') }));

        const ownedSet = new Set(owned);
        // A node is a table to delete; an edge points at the parent it must outlive.
        const nodes = new Set(owned);
        for (const fk of fks) if (ownedSet.has(fk.parent) && !ownedSet.has(fk.child)) nodes.add(fk.child);

        const deleted = new Set<string>();
        const order: string[] = [];
        let guard = nodes.size + 5;
        while (deleted.size < nodes.size && guard-- > 0) {
            for (const node of nodes) {
                if (deleted.has(node)) continue;
                const blocked = fks.some(
                    (fk) => fk.child === node && fk.parent !== node && nodes.has(fk.parent) && !deleted.has(fk.parent),
                );
                if (!blocked) {
                    deleted.add(node);
                    order.push(node);
                }
            }
        }

        await this.ds.transaction(async (m) => {
            for (const node of order) {
                if (ownedSet.has(node)) {
                    await m.query(`DELETE FROM "${node}" WHERE company_id = $1`, [companyId]);
                    continue;
                }
                const parents = fks.filter((fk) => fk.child === node && ownedSet.has(fk.parent));
                for (const fk of parents) {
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

    async create() {
        await this.sweep();
        const code = randomBytes(3).toString('hex');
        const company = await this.ds.getRepository(Company).save(
            this.ds.getRepository(Company).create({
                name: `Demo company ${code}`,
                legalName: `Demo company ${code}`,
                currency: 'EGP',
                taxRate: 14,
                isActive: true,
                isDemo: true,
                demoExpiresAt: new Date(Date.now() + DEMO_HOURS * 3600 * 1000),
            }),
        );

        let user: User;
        try {
            // Not wrapped in one transaction on purpose: invoice and payment creation each open
            // their own, on their own connection, and would not see customers or products that this
            // one had not committed yet. A failed seed is cleaned up instead.
            user = await this.seed(this.ds.manager, company, code);
        } catch (error) {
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

    /** Clears this session's play and hands back a fresh demo with the same shape. */
    async reset(user: { companyId: string; isDemo?: boolean }) {
        const company = await this.ds.getRepository(Company).findOneBy({ id: user.companyId });
        if (!company || !company.isDemo) throw new BadRequestException('This session is not a demo session');
        await this.purge(company.id);
        return this.create();
    }

    /** The write cap, counted from the rows themselves rather than a counter that can drift. */
    async assertCanWrite(companyId: string) {
        const [{ n }] = await this.ds.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [companyId]);
        if (n >= MAX_INVOICES_PER_DEMO) {
            throw new BadRequestException(DEMO_WRITE_CAP_MESSAGE);
        }
    }

    private async seed(m: EntityManager, company: Company, code: string) {
        await this.accounting.seedChartOfAccounts(company.id, m);

        const role = await m.save(Role, m.create(Role, { companyId: company.id, name: 'Company manager', permissions: ALL_PERMISSIONS, isSystem: true }));
        const user = await m.save(User, m.create(User, {
            companyId: company.id,
            email: `visitor.${code}@demo.local`,
            passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 10),
            fullName: 'Demo visitor',
            roleId: role.id,
        } as any));

        const today = new Date().toISOString().slice(0, 10);
        const customers = await m.save(Customer, CUSTOMERS.map((name, i) => m.create(Customer, {
            companyId: company.id, code: `CUST-${String(i + 1).padStart(4, '0')}`, name, phone: `0100${String(1000000 + i)}`, address: 'Cairo',
        } as any)));
        const suppliers = await m.save(Supplier, SUPPLIERS.map((name, i) => m.create(Supplier, {
            companyId: company.id, code: `SUP-${String(i + 1).padStart(4, '0')}`, name, phone: `0111${String(2000000 + i)}`, address: 'Cairo',
        } as any)));

        for (let i = 0; i < PRODUCTS.length; i++) {
            const [name, cost] = PRODUCTS[i];
            const p = await m.save(Product, m.create(Product, {
                companyId: company.id, sku: `SKU-${String(i + 1).padStart(4, '0')}`, name,
                unit: 'piece', price: Math.round(cost * 1.35), cost, taxRate: 14, reorderLevel: 5, isActive: true,
            } as any));
            await this.inventory.move(m, { companyId: company.id, productId: p.id, qty: 40, unitCost: cost, type: 'opening', refType: 'product', refId: p.id, date: today, note: 'Opening balance' } as any);
        }

        // A handful of real documents, so every screen has something in it on the first click.
        const u = { id: user.id, companyId: company.id, fullName: user.fullName } as any;
        const created: Invoice[] = [];
        for (let i = 0; i < 6; i++) {
            const customer = customers[i % customers.length];
            const product = await m.getRepository(Product).findOneBy({ companyId: company.id, sku: `SKU-${String((i % PRODUCTS.length) + 1).padStart(4, '0')}` });
            const inv = await this.invoices.create(u, {
                customerId: customer.id, date: today, dueDate: today,
                items: [{ productId: product.id, quantity: 2 + (i % 3), unitPrice: Number(product.price) }],
            } as any);
            await this.invoices.post(u, inv.id);
            created.push(inv);
        }
        for (let i = 0; i < 3; i++) {
            await this.payments.create(u, { invoiceId: created[i].id, amount: Number(created[i].total) / 2, paidDate: today, method: 'cash' } as any);
        }
        return user;
    }
}
