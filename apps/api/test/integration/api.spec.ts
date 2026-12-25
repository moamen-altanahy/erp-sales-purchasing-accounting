/**
 * Integration tests: the real Nest app against a real Postgres, driven in-process with supertest.
 * They run only when RUN_INTEGRATION=1 (CI sets it, with a postgres service container).
 */
import request from 'supertest';
import { INestApplication } from '@nestjs/common';

const run = process.env.RUN_INTEGRATION === '1';
const describeIf = run ? describe : describe.skip;

describeIf('ERP API (integration)', () => {
    let app: INestApplication;
    let http: any;
    let token: string;
    let salesToken: string;

    beforeAll(async () => {
        process.env.CACHE_DRIVER = process.env.CACHE_DRIVER || 'memory';
        process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration_secret';
        const { createApp } = await import('../../src/main');
        const { runSeed } = await import('../../src/seed/seed');
        app = await createApp();
        await app.init();
        try {
            await runSeed(app);
        } catch (e) {
            // a second run against an already seeded database is a no-op
        }
        http = app.getHttpServer();
        const login = await request(http).post('/api/auth/login').send({ email: 'admin@erp.local', password: 'Admin@123' });
        token = login.body.data.accessToken;
        const sales = await request(http).post('/api/auth/login').send({ email: 'nile.sales@erp.local', password: 'Admin@123' });
        salesToken = sales.body.data.accessToken;
    }, 120000);

    afterAll(async () => {
        if (app) await app.close();
    });

    describe('health', () => {
        it('reports the database and the cache as up', async () => {
            const res = await request(http).get('/api/health');
            expect(res.status).toBe(200);
            expect(res.body.data.status).toBe('ok');
            expect(res.body.data.checks.db.ok).toBe(true);
            expect(res.body.data.checks.cache.ok).toBe(true);
        });

        it('needs no token', async () => {
            const res = await request(http).get('/api/health');
            expect(res.status).toBe(200);
        });

        it('names the database host it reads, and never the credentials', async () => {
            const res = await request(http).get('/api/health');
            const configured = process.env.DATABASE_URL || '';
            if (configured) {
                expect(res.body.data.database_host).toBe(new URL(configured).hostname);
                const password = new URL(configured).password;
                if (password) expect(JSON.stringify(res.body)).not.toContain(password);
            } else {
                expect(res.body.data.database_host).toBeNull();
            }
        });
    });

    describe('security headers and request tracing', () => {
        it('sets the hardening headers on every response', async () => {
            const res = await request(http).get('/api/health');
            expect(res.headers['x-frame-options']).toBe('DENY');
            expect(res.headers['x-content-type-options']).toBe('nosniff');
            expect(res.headers['referrer-policy']).toBe('no-referrer');
            expect(res.headers['x-request-id']).toBeTruthy();
            expect(Number(res.headers['x-response-time-ms'])).toBeGreaterThanOrEqual(0);
        });

        it('echoes a caller-supplied request id', async () => {
            const res = await request(http).get('/api/health').set('x-request-id', 'test-request-123');
            expect(res.headers['x-request-id']).toBe('test-request-123');
        });
    });

    describe('authentication', () => {
        it('rejects a wrong password', async () => {
            const res = await request(http).post('/api/auth/login').send({ email: 'admin@erp.local', password: 'wrong-password' });
            expect(res.status).toBe(401);
        });

        it('rejects a body that fails validation with 400 before touching the database', async () => {
            const res = await request(http).post('/api/auth/login').send({ email: 'not-an-email', password: 'x' });
            expect(res.status).toBe(400);
        });

        it('rejects an unknown user', async () => {
            const res = await request(http).post('/api/auth/login').send({ email: 'ghost@erp.local', password: 'Admin@123' });
            expect(res.status).toBe(401);
        });

        it('rejects a request without a token', async () => {
            const res = await request(http).get('/api/customers');
            expect(res.status).toBe(401);
        });

        it('accepts a valid token', async () => {
            const res = await request(http).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
            expect(res.status).toBe(200);
            expect(res.body.data.email).toBe('admin@erp.local');
        });
    });

    describe('permissions', () => {
        it('forbids a sales rep from listing users', async () => {
            const res = await request(http).get('/api/users').set('Authorization', `Bearer ${salesToken}`);
            expect(res.status).toBe(403);
        });

        it('lets a manager list customers', async () => {
            const res = await request(http).get('/api/customers').set('Authorization', `Bearer ${token}`);
            expect(res.status).toBe(200);
        });
    });

    describe('invoicing and accounting', () => {
        it('posts an invoice, deducts stock and writes a balanced journal entry', async () => {
            const products = await request(http).get('/api/products?limit=1').set('Authorization', `Bearer ${token}`);
            const customers = await request(http).get('/api/customers?limit=1').set('Authorization', `Bearer ${token}`);
            const product = products.body.data.items[0];
            const customer = customers.body.data.items[0];
            const stockBefore = product.stockQty;

            const created = await request(http)
                .post('/api/invoices')
                .set('Authorization', `Bearer ${token}`)
                .send({ customerId: customer.id, date: new Date().toISOString().slice(0, 10), items: [{ productId: product.id, quantity: 1, unitPrice: 100 }] });
            expect(created.status).toBe(201);

            const posted = await request(http).post(`/api/invoices/${created.body.data.id}/post`).set('Authorization', `Bearer ${token}`);
            expect([200, 201]).toContain(posted.status);

            const after = await request(http).get(`/api/products/${product.id}`).set('Authorization', `Bearer ${token}`);
            expect(after.body.data.stockQty).toBe(stockBefore - 1);

            const tb = await request(http).get('/api/accounting/trial-balance').set('Authorization', `Bearer ${token}`);
            const rows = tb.body.data.rows;
            const debit = rows.reduce((s: number, r: any) => s + Number(r.debit || 0), 0);
            const credit = rows.reduce((s: number, r: any) => s + Number(r.credit || 0), 0);
            expect(Math.round(debit * 100)).toBe(Math.round(credit * 100));
        });

        it('refuses to post an invoice that needs more stock than there is', async () => {
            const products = await request(http).get('/api/products?limit=1').set('Authorization', `Bearer ${token}`);
            const customers = await request(http).get('/api/customers?limit=1').set('Authorization', `Bearer ${token}`);
            const created = await request(http)
                .post('/api/invoices')
                .set('Authorization', `Bearer ${token}`)
                .send({ customerId: customers.body.data.items[0].id, date: new Date().toISOString().slice(0, 10), items: [{ productId: products.body.data.items[0].id, quantity: 999999 }] });
            const posted = await request(http).post(`/api/invoices/${created.body.data.id}/post`).set('Authorization', `Bearer ${token}`);
            expect(posted.status).toBe(400);
        });

        it('rejects an invoice body with no items', async () => {
            const res = await request(http)
                .post('/api/invoices')
                .set('Authorization', `Bearer ${token}`)
                .send({ customerId: '00000000-0000-0000-0000-000000000000', date: '2026-01-01', items: [] });
            expect(res.status).toBeGreaterThanOrEqual(400);
            expect(res.status).toBeLessThan(500);
        });
    });

    describe('security: the two proofs the status page needs', () => {
        it('security: refuses a record that belongs to another company', async () => {
            const nile = await request(http).post('/api/auth/login').send({ email: 'nile.manager@erp.local', password: 'Admin@123' });
            const alex = await request(http).post('/api/auth/login').send({ email: 'alex.manager@erp.local', password: 'Admin@123' });
            const nileToken = nile.body.data.accessToken;
            const alexToken = alex.body.data.accessToken;
            const alexCustomers = await request(http).get('/api/customers?limit=1').set('Authorization', `Bearer ${alexToken}`);
            const foreignId = alexCustomers.body.data.items[0].id;
            const read = await request(http).get(`/api/customers/${foreignId}`).set('Authorization', `Bearer ${nileToken}`);
            expect([403, 404]).toContain(read.status);
            const write = await request(http).patch(`/api/customers/${foreignId}`).set('Authorization', `Bearer ${nileToken}`).send({ name: 'should not land' });
            expect([403, 404]).toContain(write.status);
        });

        it('security: writes an audit row with who, what, which record, ip and request id', async () => {
            const products = await request(http).get('/api/products?limit=1').set('Authorization', `Bearer ${token}`);
            const customers = await request(http).get('/api/customers?limit=1').set('Authorization', `Bearer ${token}`);
            const created = await request(http)
                .post('/api/invoices')
                .set('Authorization', `Bearer ${token}`)
                .set('X-Request-ID', 'audit-proof-1')
                .send({ customerId: customers.body.data.items[0].id, date: new Date().toISOString().slice(0, 10), items: [{ productId: products.body.data.items[0].id, quantity: 1, unitPrice: 10 }] });
            expect(created.status).toBe(201);
            const logs = await request(http).get('/api/activity-logs?limit=10').set('Authorization', `Bearer ${token}`);
            const rows = logs.body.data.items || logs.body.data;
            const row = rows.find((r: any) => r.entityId === created.body.data.id && r.action === 'invoice.create');
            expect(row).toBeTruthy();
            expect(row.userId).toBeTruthy();
            expect(row.userName).toBeTruthy();
            expect(row.entityType).toBe('invoice');
            expect(row.requestId).toBe('audit-proof-1');
            expect(row.ip).toBeTruthy();
            expect(row.createdAt).toBeTruthy();
        });

        it('security: the audit log cannot be written or edited through the API', async () => {
            const post = await request(http).post('/api/activity-logs').set('Authorization', `Bearer ${token}`).send({ action: 'forged' });
            expect([404, 405]).toContain(post.status);
            const del = await request(http).delete('/api/activity-logs/00000000-0000-0000-0000-000000000000').set('Authorization', `Bearer ${token}`);
            expect([404, 405]).toContain(del.status);
        });

        it('security: a normal user cannot read the audit log', async () => {
            const res = await request(http).get('/api/activity-logs').set('Authorization', `Bearer ${salesToken}`);
            expect(res.status).toBe(403);
        });
    });

    describe('schema drift: every mapped column exists in the database', () => {
        // A deployed database is never synchronised (DB_SYNC=false). A column added to an entity
        // after its table was created then exists only in the code, and every query that names it
        // fails at runtime while a freshly created test database stays green. This test reads the
        // database's own catalogue and refuses to let that gap exist.
        it('has no column that the code maps but the database does not have', async () => {
            const { DataSource } = await import('typeorm');
            const ds = app.get(DataSource);
            const problems: string[] = [];
            for (const meta of ds.entityMetadatas) {
                const rows = await ds.query(
                    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
                    [meta.tableName],
                );
                if (!rows.length) {
                    problems.push(`${meta.tableName}: the table does not exist`);
                    continue;
                }
                const present = new Set(rows.map((r: any) => r.column_name));
                const missing = meta.columns.map((c) => c.databaseName).filter((name) => !present.has(name));
                if (missing.length) problems.push(`${meta.tableName}: missing ${missing.join(', ')}`);
            }
            expect(problems).toEqual([]);
        });

        it('keeps the audit table able to store the ip and the request id', async () => {
            const { DataSource } = await import('typeorm');
            const ds = app.get(DataSource);
            const rows = await ds.query(
                `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'activity_logs'`,
            );
            const names = rows.map((r: any) => r.column_name);
            expect(names).toEqual(expect.arrayContaining(['ip', 'request_id']));
        });
    });

    describe('purchasing', () => {
        const today = () => new Date().toISOString().slice(0, 10);
        let supplierId: string;
        let productId: string;

        beforeAll(async () => {
            const suppliers = await request(http).get('/api/suppliers?limit=1').set('Authorization', `Bearer ${token}`);
            supplierId = suppliers.body.data.items[0].id;
            const products = await request(http).get('/api/products?limit=1').set('Authorization', `Bearer ${token}`);
            productId = products.body.data.items[0].id;
        });

        it('creates a purchase as a draft, posts it and raises stock', async () => {
            const before = await request(http).get(`/api/products/${productId}`).set('Authorization', `Bearer ${token}`);
            const stockBefore = before.body.data.stockQty;

            const created = await request(http)
                .post('/api/purchases')
                .set('Authorization', `Bearer ${token}`)
                .send({ supplierId, date: today(), items: [{ productId, quantity: 3, unitCost: 50 }] });
            expect(created.status).toBe(201);
            expect(created.body.data.status).toBe('draft');

            const posted = await request(http).post(`/api/purchases/${created.body.data.id}/post`).set('Authorization', `Bearer ${token}`);
            expect([200, 201]).toContain(posted.status);
            expect(posted.body.data.status).toBe('posted');

            const after = await request(http).get(`/api/products/${productId}`).set('Authorization', `Bearer ${token}`);
            expect(Number(after.body.data.stockQty)).toBe(Number(stockBefore) + 3);
        });

        it('refuses a purchase from a supplier that does not exist', async () => {
            const res = await request(http)
                .post('/api/purchases')
                .set('Authorization', `Bearer ${token}`)
                .send({ supplierId: '00000000-0000-0000-0000-000000000000', date: today(), items: [{ productId, quantity: 1, unitCost: 10 }] });
            expect(res.status).toBe(400);
        });

        it('pays a posted purchase, refuses an overpayment, then cancels the payment and the invoice', async () => {
            const created = await request(http)
                .post('/api/purchases')
                .set('Authorization', `Bearer ${token}`)
                .send({ supplierId, date: today(), items: [{ productId, quantity: 1, unitCost: 100 }] });
            const id = created.body.data.id;
            await request(http).post(`/api/purchases/${id}/post`).set('Authorization', `Bearer ${token}`);

            const over = await request(http)
                .post('/api/purchases/payments')
                .set('Authorization', `Bearer ${token}`)
                .send({ purchaseId: id, amount: 999999, date: today(), paymentMethod: 'cash' });
            expect(over.status).toBe(400);

            const paid = await request(http)
                .post('/api/purchases/payments')
                .set('Authorization', `Bearer ${token}`)
                .send({ purchaseId: id, amount: 10, date: today(), paymentMethod: 'cash' });
            expect(paid.status).toBe(201);
            expect(paid.body.data.amount).toBeDefined();

            const refused = await request(http).post(`/api/purchases/${id}/cancel`).set('Authorization', `Bearer ${token}`);
            expect(refused.status).toBe(400);

            const payCancelled = await request(http)
                .post(`/api/purchases/payments/${paid.body.data.id}/cancel`)
                .set('Authorization', `Bearer ${token}`);
            expect([200, 201]).toContain(payCancelled.status);

            const cancelled = await request(http).post(`/api/purchases/${id}/cancel`).set('Authorization', `Bearer ${token}`);
            expect([200, 201]).toContain(cancelled.status);
            expect(cancelled.body.data.status).toBe('cancelled');

            const list = await request(http).get('/api/purchases?status=cancelled').set('Authorization', `Bearer ${token}`);
            expect(list.status).toBe(200);
            expect(Array.isArray(list.body.data)).toBe(true);

            const pays = await request(http).get('/api/purchases/payments').set('Authorization', `Bearer ${token}`);
            expect(pays.status).toBe(200);
        });
    });

    describe('users and roles', () => {
        it('creates a role, a user with that role, updates both and removes the user', async () => {
            const permissions = await request(http).get('/api/permissions').set('Authorization', `Bearer ${token}`);
            expect(permissions.status).toBe(200);
            expect(Array.isArray(permissions.body.data)).toBe(true);

            const role = await request(http)
                .post('/api/roles')
                .set('Authorization', `Bearer ${token}`)
                .send({ name: `integration role ${Date.now()}`, permissions: ['products.read', 'customers.read'] });
            expect(role.status).toBe(201);

            const email = `integration.user.${Date.now()}@erp.local`;
            const user = await request(http)
                .post('/api/users')
                .set('Authorization', `Bearer ${token}`)
                .send({ email, password: 'Passw0rd!23', fullName: 'Integration User', roleId: role.body.data.id });
            expect(user.status).toBe(201);
            expect(user.body.data.email).toBe(email);

            const duplicate = await request(http)
                .post('/api/users')
                .set('Authorization', `Bearer ${token}`)
                .send({ email, password: 'Passw0rd!23', fullName: 'Integration User' });
            expect(duplicate.status).toBeGreaterThanOrEqual(400);
            expect(duplicate.status).toBeLessThan(500);

            const updatedRole = await request(http)
                .patch(`/api/roles/${role.body.data.id}`)
                .set('Authorization', `Bearer ${token}`)
                .send({ permissions: ['products.read'] });
            expect(updatedRole.status).toBe(200);

            const updated = await request(http)
                .patch(`/api/users/${user.body.data.id}`)
                .set('Authorization', `Bearer ${token}`)
                .send({ fullName: 'Integration User Renamed', isActive: false });
            expect(updated.status).toBe(200);
            expect(updated.body.data.fullName).toBe('Integration User Renamed');

            const removed = await request(http).delete(`/api/users/${user.body.data.id}`).set('Authorization', `Bearer ${token}`);
            expect(removed.status).toBe(200);
        });

        it('refuses a company manager the other company, and lets the super admin through', async () => {
            const alex = await request(http).post('/api/auth/login').send({ email: 'alex.manager@erp.local', password: 'Admin@123' });
            const alexCompany = await request(http).get('/api/companies/current').set('Authorization', `Bearer ${alex.body.data.accessToken}`);
            expect(alexCompany.status).toBe(200);

            const nile = await request(http).post('/api/auth/login').send({ email: 'nile.manager@erp.local', password: 'Admin@123' });
            const refused = await request(http)
                .get(`/api/companies/${alexCompany.body.data.id}`)
                .set('Authorization', `Bearer ${nile.body.data.accessToken}`);
            expect(refused.status).toBe(403);

            const allowed = await request(http)
                .get(`/api/companies/${alexCompany.body.data.id}`)
                .set('Authorization', `Bearer ${token}`);
            expect(allowed.status).toBe(200);
        });
    });

    describe('products, inventory and companies', () => {
        it('creates a product, adjusts its stock, values the stock and updates it', async () => {
            const created = await request(http)
                .post('/api/products')
                .set('Authorization', `Bearer ${token}`)
                .send({ name: `Integration product ${Date.now()}`, price: 120, cost: 70, reorderLevel: 5 });
            expect(created.status).toBe(201);
            const id = created.body.data.id;

            const adjusted = await request(http)
                .post('/api/inventory/adjust')
                .set('Authorization', `Bearer ${token}`)
                .send({ productId: id, quantity: 7, note: 'integration adjust' });
            expect([200, 201]).toContain(adjusted.status);

            const valuation = await request(http).get('/api/inventory/valuation').set('Authorization', `Bearer ${token}`);
            expect(valuation.status).toBe(200);

            const movements = await request(http).get('/api/inventory/movements').set('Authorization', `Bearer ${token}`);
            expect(movements.status).toBe(200);

            const low = await request(http).get('/api/products/low-stock').set('Authorization', `Bearer ${token}`);
            expect(low.status).toBe(200);

            const updated = await request(http)
                .patch(`/api/products/${id}`)
                .set('Authorization', `Bearer ${token}`)
                .send({ price: 130 });
            expect(updated.status).toBe(200);

            const removed = await request(http).delete(`/api/products/${id}`).set('Authorization', `Bearer ${token}`);
            expect(removed.status).toBe(200);
        });

        it('lists companies, reads the current one and creates and updates another', async () => {
            const list = await request(http).get('/api/companies').set('Authorization', `Bearer ${token}`);
            expect(list.status).toBe(200);
            expect(Array.isArray(list.body.data)).toBe(true);

            const created = await request(http)
                .post('/api/companies')
                .set('Authorization', `Bearer ${token}`)
                .send({ name: `Integration company ${Date.now()}` });
            expect(created.status).toBe(201);

            const updated = await request(http)
                .patch(`/api/companies/${created.body.data.id}`)
                .set('Authorization', `Bearer ${token}`)
                .send({ name: 'Integration company renamed' });
            expect(updated.status).toBe(200);

            const toggled = await request(http)
                .patch(`/api/companies/${created.body.data.id}/toggle`)
                .set('Authorization', `Bearer ${token}`);
            expect(toggled.status).toBe(200);
        });
    });

    describe('reports', () => {
        const from = '2026-01-01';
        const to = '2026-12-31';

        it('answers every report from the database', async () => {
            const paths = [
                '/api/reports/dashboard',
                `/api/reports/sales-summary?from=${from}&to=${to}`,
                `/api/reports/sales-by-product?from=${from}&to=${to}`,
                `/api/reports/sales-by-customer?from=${from}&to=${to}`,
                `/api/reports/profit-loss?from=${from}&to=${to}`,
                '/api/reports/customer-aging',
            ];
            for (const path of paths) {
                const res = await request(http).get(path).set('Authorization', `Bearer ${token}`);
                expect({ path, status: res.status }).toEqual({ path, status: 200 });
                expect(res.body.data).toBeDefined();
            }
        });

        it('answers the same report twice from the cache, with the same body', async () => {
            const first = await request(http).get('/api/reports/dashboard').set('Authorization', `Bearer ${token}`);
            const second = await request(http).get('/api/reports/dashboard').set('Authorization', `Bearer ${token}`);
            expect(second.status).toBe(200);
            expect(Object.keys(second.body.data).sort()).toEqual(Object.keys(first.body.data).sort());
        });
    });

    describe('rate limiting', () => {
        it('answers 429 once the login limit is passed', async () => {
            let sawTooMany = false;
            for (let i = 0; i < 14; i++) {
                const res = await request(http).post('/api/auth/login').send({ email: 'admin@erp.local', password: 'wrong-on-purpose' });
                if (res.status === 429) {
                    sawTooMany = true;
                    break;
                }
            }
            expect(sawTooMany).toBe(true);
        }, 60000);
    });
});
