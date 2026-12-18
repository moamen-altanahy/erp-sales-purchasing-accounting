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
