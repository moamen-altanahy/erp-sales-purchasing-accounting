/**
 * The one-click demo session: a visitor presses one button and lands signed in, inside a company
 * of their own with real documents in it. These tests hold the promises that makes possible:
 * the data is there, it is only theirs, the writes are capped, reset starts over, and an expired
 * demo leaves nothing behind.
 */
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';

const run = process.env.RUN_INTEGRATION === '1';
const describeIf = run ? describe : describe.skip;

/** List endpoints answer with a bare array or a paged object, depending on the route. */
const rows = (res: any): any[] => {
    const body = res.body?.data;
    if (Array.isArray(body)) return body;
    return body?.items || body?.rows || body?.data || [];
};

describeIf('One-click demo session (integration)', () => {
    let app: INestApplication;
    let http: any;
    let db: DataSource;
    let adminToken: string;

    beforeAll(async () => {
        process.env.CACHE_DRIVER = process.env.CACHE_DRIVER || 'memory';
        process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration_secret';
        const { createApp } = await import('../../src/main');
        const { runSeed } = await import('../../src/seed/seed');
        app = await createApp();
        await app.init();
        try {
            await runSeed(app);
        } catch {
            // a second run against an already seeded database is a no-op
        }
        http = app.getHttpServer();
        db = app.get(DataSource);
        const login = await request(http).post('/api/auth/login').send({ email: 'admin@erp.local', password: 'Admin@123' });
        adminToken = login.body.data.accessToken;
    }, 120000);

    afterAll(async () => {
        if (app) await app.close();
    });

    const startDemo = async () => {
        const res = await request(http).post('/api/demo/session');
        // The body carries the reason a seed failed; a bare status code hides it.
        if (res.status !== 201) throw new Error(`session answered ${res.status}: ${JSON.stringify(res.body)}`);
        return res.body.data;
    };

    it('hands a visitor their own company, seeded, with a token that works', async () => {
        const session = await startDemo();
        expect(session.accessToken).toBeTruthy();
        expect(session.company.id).toBeTruthy();
        expect(new Date(session.expiresAt).getTime()).toBeGreaterThan(Date.now());

        const me = await request(http).get('/api/auth/me').set('Authorization', `Bearer ${session.accessToken}`);
        expect(me.status).toBe(200);
        expect(me.body.data.companyId).toBe(session.company.id);

        const customers = await request(http).get('/api/customers').set('Authorization', `Bearer ${session.accessToken}`);
        const products = await request(http).get('/api/products').set('Authorization', `Bearer ${session.accessToken}`);
        const invoices = await request(http).get('/api/invoices').set('Authorization', `Bearer ${session.accessToken}`);
        const entries = await request(http).get('/api/accounting/entries').set('Authorization', `Bearer ${session.accessToken}`);
        const movements = await request(http).get('/api/inventory/movements').set('Authorization', `Bearer ${session.accessToken}`);

        expect(rows(customers).length).toBe(10);
        expect(rows(products).length).toBe(12);
        // A month of trading, one or two invoices a day and none on Fridays: the count depends on
        // which weekday the month starts, so the promise is the shape, not a fixed number.
        const seededInvoices = (await db.query(`SELECT demo_seeded_invoices AS n FROM companies WHERE id = $1`, [session.company.id]))[0].n;
        expect(Number(seededInvoices)).toBeGreaterThanOrEqual(20);
        expect(Number(seededInvoices)).toBeLessThanOrEqual(40);
        // The list endpoint pages at twenty; the month is longer than one page.
        expect(rows(invoices).length).toBeGreaterThanOrEqual(20);
        expect(rows(entries).length).toBeGreaterThanOrEqual(seededInvoices);
        expect(rows(movements).length).toBeGreaterThanOrEqual(12);
    }, 60000);

    it('copies the same book into a session without seeding it again', async () => {
        // The template is built once; every session is a copy of it. A copy that loses a table,
        // or gains one the template does not have, would hand the visitor a book that does not
        // add up, so the row counts are compared table by table.
        const [template] = await db.query(`SELECT company_id FROM demo_template WHERE id = 'default'`);
        expect(template?.company_id).toBeTruthy();

        const tables = [
            'accounts', 'roles', 'users', 'customers', 'suppliers', 'products',
            'journal_entries', 'purchase_invoices', 'invoices', 'payments',
            'inventory_movements', 'sales_returns',
        ];
        const countFor = async (companyId: string) => {
            const out: Record<string, number> = {};
            for (const t of tables) {
                const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM ${t} WHERE company_id = $1`, [companyId]);
                out[t] = n;
            }
            return out;
        };

        const first = await request(http).post('/api/demo/session').send({});
        expect(first.status).toBe(201);
        const second = await request(http).post('/api/demo/session').send({});
        expect(second.status).toBe(201);

        const templateCounts = await countFor(template.company_id);
        expect(await countFor(first.body.data.company.id)).toEqual(templateCounts);
        expect(await countFor(second.body.data.company.id)).toEqual(templateCounts);

        // The template itself is never handed out, and the two sessions share no row ids.
        expect(first.body.data.company.id).not.toBe(template.company_id);
        const [a] = await db.query(`SELECT id FROM invoices WHERE company_id = $1 LIMIT 1`, [first.body.data.company.id]);
        const [b] = await db.query(`SELECT id FROM invoices WHERE company_id = $1 LIMIT 1`, [second.body.data.company.id]);
        expect(a.id).not.toBe(b.id);
    });

    it('keeps the demo and the real company out of each other', async () => {
        const session = await startDemo();
        const demoHeader = { Authorization: `Bearer ${session.accessToken}` };
        const adminHeader = { Authorization: `Bearer ${adminToken}` };

        const demoCustomers = rows(await request(http).get('/api/customers').set(demoHeader)).map((c: any) => c.id);
        const realCustomers = rows(await request(http).get('/api/customers').set(adminHeader)).map((c: any) => c.id);
        expect(demoCustomers.length).toBeGreaterThan(0);
        expect(realCustomers.length).toBeGreaterThan(0);
        expect(demoCustomers.filter((id: string) => realCustomers.includes(id))).toEqual([]);

        // A real row is not reachable from the demo, and a demo row is not reachable from the real
        // company: both are looked up by id inside the caller's own company.
        const demoInvoice = rows(await request(http).get('/api/invoices').set(demoHeader))[0];
        const realInvoice = rows(await request(http).get('/api/invoices').set(adminHeader))[0];
        if (realInvoice) {
            const peek = await request(http).get(`/api/invoices/${realInvoice.id}`).set(demoHeader);
            expect(peek.status).toBe(404);
        }
        if (demoInvoice) {
            const peek = await request(http).get(`/api/invoices/${demoInvoice.id}`).set(adminHeader);
            expect(peek.status).toBe(404);
        }
    }, 60000);

    it('caps the writes and points the visitor at the reset', async () => {
        const session = await startDemo();
        const header = { Authorization: `Bearer ${session.accessToken}` };
        const baseline = await db.query(`SELECT demo_seeded_invoices AS n FROM companies WHERE id = $1`, [session.company.id]);
        const seeded = Number(baseline[0].n);
        expect(seeded).toBeGreaterThan(0);
        const customer = rows(await request(http).get('/api/customers').set(header))[0];
        const product = rows(await request(http).get('/api/products').set(header))[0];
        const today = new Date().toISOString().slice(0, 10);
        const body = { customerId: customer.id, date: today, dueDate: today, items: [{ productId: product.id, quantity: 1 }] };

        const codes: number[] = [];
        for (let i = 0; i < 13; i++) {
            const res = await request(http).post('/api/invoices').set(header).send(body);
            codes.push(res.status);
            if (res.status === 400) {
                expect(String(res.body.message)).toContain('capped at 12 invoices');
                expect(String(res.body.message)).toContain('Reset demo');
            }
        }
        // The cap counts the visitor's own writes, not the seeded month: twelve fit, the next is refused.
        expect(codes.slice(0, 12)).toEqual(Array(12).fill(201));
        expect(codes[12]).toBe(400);

        const after = await db.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [session.company.id]);
        expect(after[0].n).toBe(seeded + 12);
    }, 90000);

    it('resets to a fresh session with the seeded numbers back', async () => {
        const session = await startDemo();
        const header = { Authorization: `Bearer ${session.accessToken}` };
        const fresh = await request(http).post('/api/demo/session/reset').set(header);
        expect(fresh.status).toBe(201);
        expect(fresh.body.data.company.id).not.toBe(session.company.id);

        const freshHeader = { Authorization: `Bearer ${fresh.body.data.accessToken}` };
        const invoices = await db.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [fresh.body.data.company.id]);
        const baseline = await db.query(`SELECT demo_seeded_invoices AS n FROM companies WHERE id = $1`, [fresh.body.data.company.id]);
        expect(invoices[0].n).toBe(Number(baseline[0].n));

        // The old demo is gone with its rows, not just hidden.
        const left = await db.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [session.company.id]);
        expect(left[0].n).toBe(0);
    }, 60000);

    it('sweeps an expired demo out of the database, children included', async () => {
        const expired = await startDemo();
        await db.query(`UPDATE companies SET demo_expires_at = now() - interval '1 minute' WHERE id = $1`, [expired.company.id]);

        const next = await startDemo(); // create() sweeps first
        expect(next.company.id).not.toBe(expired.company.id);

        const company = await db.query(`SELECT count(*)::int AS n FROM companies WHERE id = $1`, [expired.company.id]);
        const invoices = await db.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [expired.company.id]);
        const customers = await db.query(`SELECT count(*)::int AS n FROM customers WHERE company_id = $1`, [expired.company.id]);
        expect(company[0].n).toBe(0);
        expect(invoices[0].n).toBe(0);
        expect(customers[0].n).toBe(0);
    }, 60000);
});

/**
 * The trial session has to look like a company trading, not an empty shell: the dashboard's
 * top-product list reads in the same order as the numbers printed beside it, and the month of
 * trading covers most days instead of one spike.
 */
describeIf('A trial session reads like a trading company (integration)', () => {
    let app: INestApplication;
    let http: any;
    let header: Record<string, string>;

    beforeAll(async () => {
        process.env.CACHE_DRIVER = process.env.CACHE_DRIVER || 'memory';
        process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration_secret';
        const { createApp } = await import('../../src/main');
        app = await createApp();
        await app.init();
        http = app.getHttpServer();
        const session = await request(http).post('/api/demo/session');
        header = { Authorization: `Bearer ${session.body.data.accessToken}` };
    }, 120000);

    afterAll(async () => {
        if (app) await app.close();
    });

    it('lists the top products in descending order of the sales figure it prints', async () => {
        const res = await request(http).get('/api/reports/dashboard').set(header);
        expect(res.status).toBe(200);
        const top = res.body.data.topProducts || [];
        expect(top.length).toBeGreaterThan(1);
        const sales = top.map((p: any) => Number(p.sales));
        expect(sales).toEqual([...sales].sort((a, b) => b - a));
    }, 60000);

    it('shows trading across most of the month, not a single spike', async () => {
        const res = await request(http).get('/api/reports/dashboard').set(header);
        const daily = res.body.data.dailySales || [];
        expect(daily.length).toBeGreaterThanOrEqual(28);
        const tradingDays = daily.filter((d: any) => Number(d.total) > 0);
        expect(tradingDays.length).toBeGreaterThanOrEqual(20);
    }, 60000);
});
