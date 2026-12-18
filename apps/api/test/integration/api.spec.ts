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
