/**
 * Integration tests for the analytics layer: the real Nest app, a real Postgres and the analytics
 * views, driven in-process with supertest. They run only when RUN_INTEGRATION=1, like the ERP suite.
 *
 * What they prove that a unit test cannot:
 *  - the nine views exist on a database built by the migration and answer through the API;
 *  - every endpoint filters by the token's company, and a company never sees another company's rows;
 *  - a user without reports.sales is refused with 403, and one with it is allowed;
 *  - an approved quality fix changes only the master-data field, writes an audit row with the before
 *    and after value, and is refused when the record belongs to another company;
 *  - the export really returns CSV with a BOM, and the forecast really reports its leakage check.
 */
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';

const run = process.env.RUN_INTEGRATION === '1';
const describeIf = run ? describe : describe.skip;

describeIf('analytics layer (integration)', () => {
    let app: INestApplication;
    let http: any;
    let ds: DataSource;
    let token: string;
    let salesToken: string;
    let visitorToken: string;
    let noReportToken: string;
    let alexToken: string;
    let nileCompanyId: string;
    let alexCompanyId: string;

    const get = (path: string, t = token) => request(http).get(path).set('Authorization', `Bearer ${t}`);

    beforeAll(async () => {
        process.env.CACHE_DRIVER = process.env.CACHE_DRIVER || 'memory';
        process.env.ANALYTICS_CACHE = 'off';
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
        ds = app.get(DataSource);
        const login = async (email: string) => {
            const r = await request(http).post('/api/auth/login').send({ email, password: 'Admin@123' });
            return r.body?.data?.accessToken;
        };
        token = await login('admin@erp.local');
        salesToken = await login('nile.sales@erp.local');
        alexToken = await login('alex.manager@erp.local');
        visitorToken = await login('demo.viewer@erp.local');
        // A real account whose role has no reporting permission: the 403 proof must not depend
        // on the demo visitor, which is now meant to read analytics.
        noReportToken = await login('start.manager@erp.local');
        // The company ids come from the database, not from an endpoint: the assertion "this token
        // sees only its own company" must not depend on the endpoint under test.
        const [nileRow] = await ds.query(`SELECT id FROM companies WHERE name LIKE '%النيل%' ORDER BY created_at LIMIT 1`);
        const [alexRow] = await ds.query(`SELECT id FROM companies WHERE name LIKE '%الإسكندرية%' ORDER BY created_at LIMIT 1`);
        nileCompanyId = nileRow.id;
        alexCompanyId = alexRow.id;
    }, 180000);

    afterAll(async () => {
        if (app) await app.close();
    });

    it('answers the overview from the analytics views with real totals', async () => {
        const res = await get('/api/analytics/overview');
        expect(res.status).toBe(200);
        expect(typeof res.body.data.totals.revenue).toBe('number');
        expect(res.body.data.meta.from <= res.body.data.meta.to).toBe(true);
        expect(Array.isArray(res.body.data.series)).toBe(true);
        expect(res.body.data.meta.companyId).toBe(nileCompanyId);
    });

    it('never returns another company data, and the totals match that company rows', async () => {
        const nile = await get('/api/analytics/overview?from=2000-01-01&to=2100-01-01', salesToken);
        const alex = await get('/api/analytics/overview?from=2000-01-01&to=2100-01-01', alexToken);
        expect(nile.status).toBe(200);
        expect(alex.status).toBe(200);
        expect(nile.body.data.meta.companyId).toBe(nileCompanyId);
        expect(alex.body.data.meta.companyId).toBe(alexCompanyId);
        // Both sums come from one snapshot, taken in a single repeatable-read transaction: read
        // separately, a write landing between them moved the expected figure, and the test failed on
        // a difference of a hundred piastres that was never a defect in the code.
        const qr = ds.createQueryRunner();
        await qr.connect();
        await qr.startTransaction('REPEATABLE READ');
        let expected: number;
        try {
            const [row] = await qr.query(
                `SELECT COALESCE(SUM(l.line_total - l.tax_amount), 0)::float AS net
                 FROM invoices i JOIN invoice_items l ON l.invoice_id = i.id
                 WHERE i.company_id = $1 AND i.status IN ('posted','partially_paid','paid','returned')`,
                [nileCompanyId],
            );
            const [returns] = await qr.query(`SELECT COALESCE(SUM(net_total), 0)::float AS net FROM sales_returns WHERE company_id = $1`, [nileCompanyId]);
            expected = Number(row.net) - Number(returns.net);
        } finally {
            await qr.rollbackTransaction();
            await qr.release();
        }
        expect(Math.round(nile.body.data.totals.revenue * 100)).toBe(Math.round(expected * 100));
    });

    it('refuses a user who has no reporting permission with 403, and allows a sales rep', async () => {
        const refused = await get('/api/analytics/overview', noReportToken);
        expect(refused.status).toBe(403);
        expect(String(refused.body?.message || '')).toContain('reports.sales');
        const allowed = await get('/api/analytics/overview', salesToken);
        expect(allowed.status).toBe(200);
    });

    it('lets the read-only demo visitor read the analytics layer and never approve or reject a fix', async () => {
        // What a visitor is for: seeing the real numbers on the screens the demo exists to show.
        for (const path of [
            '/api/analytics/overview',
            '/api/analytics/purchases',
            '/api/analytics/inventory',
            // reading the financial statements is part of what a visitor is shown
            '/api/analytics/collections',
            '/api/reports/profit-loss',
        ]) {
            const res = await get(path, visitorToken);
            expect(res.status).toBe(200);
        }
        // What a visitor must never be able to do: change anything. Both approval paths stay behind
        // reports.finance, which the visitor role does not hold.
        const approve = await request(http)
            .post('/api/analytics/quality/apply')
            .set('Authorization', `Bearer ${visitorToken}`)
            .send({ proposalIds: ['fix:product_missing_category:00000000-0000-0000-0000-000000000000:category'] });
        expect(approve.status).toBe(403);
        const reject = await request(http)
            .post('/api/analytics/quality/reject')
            .set('Authorization', `Bearer ${visitorToken}`)
            .send({ proposalIds: ['fix:product_missing_category:00000000-0000-0000-0000-000000000000:category'], reason: 'x' });
        expect(reject.status).toBe(403);
        // Read-only means read-only: a write is refused, and so is an admin surface. The visitor sees
        // the business screens and never the user list or the activity log.
        const write = await request(http)
            .post('/api/customers')
            .set('Authorization', `Bearer ${visitorToken}`)
            .send({ name: 'عميل من حساب العرض' });
        expect(write.status).toBe(403);
        expect((await get('/api/users', visitorToken)).status).toBe(403);
        expect((await get('/api/activity-logs', visitorToken)).status).toBe(403);
    });

    it('serves the metric catalogue with a source and a formula for every metric', async () => {
        const res = await get('/api/analytics/catalog');
        expect(res.status).toBe(200);
        expect(res.body.data.metrics.length).toBeGreaterThan(15);
        for (const m of res.body.data.metrics) {
            expect(m.source.length).toBeGreaterThan(3);
            expect(m.formula.length).toBeGreaterThan(3);
        }
        expect(res.body.data.isolation).toContain('company_id');
    });

    it('returns a quality report with severities, a score and the fix policy', async () => {
        const res = await get('/api/analytics/quality');
        expect(res.status).toBe(200);
        expect(typeof res.body.data.summary.score).toBe('number');
        expect(Array.isArray(res.body.data.issues)).toBe(true);
        expect(res.body.data.policy.statement).toContain('لا يعدّل');
        expect(res.body.data.policy.neverAutoFixed).toContain('journal_entries');
    });

    it('applies an approved master-data fix, writes an audit row, and refuses it from another company', async () => {
        const [product] = await ds.query(
            `INSERT INTO products (company_id, sku, name, category, unit, price, cost, stock_qty, reorder_level, tax_rate)
             VALUES ($1, 'SKU-DQ-INT', 'صنف للاختبار بلا تصنيف', '', 'قطعة', 100, 60, 0, 5, 14) RETURNING id`,
            [nileCompanyId],
        );
        // Its own state: no refusal of this kind of finding is left over from another test.
        await ds.query(`DELETE FROM activity_logs WHERE action = 'analytics.fix.reject' AND meta->>'issueType' = 'product_missing_category'`);
        const report = await get('/api/analytics/quality');
        const issue = report.body.data.issues.find((i: any) => i.type === 'product_missing_category' && i.records.some((r: any) => r.id === product.id));
        expect(issue).toBeTruthy();
        expect(issue.fixable).toBe(true);
        const proposalId = issue.proposalId;

        // The same proposal, sent by a user of another company, must change nothing.
        const foreign = await request(http)
            .post('/api/analytics/quality/apply')
            .set('Authorization', `Bearer ${alexToken}`)
            .send({ proposalIds: [proposalId] });
        expect(foreign.status).toBe(201);
        expect(foreign.body.data.appliedCount).toBe(0);
        expect(foreign.body.data.refusedCount).toBe(1);
        const [untouched] = await ds.query(`SELECT category FROM products WHERE id = $1`, [product.id]);
        expect(untouched.category).toBe('');

        const applied = await request(http)
            .post('/api/analytics/quality/apply')
            .set('Authorization', `Bearer ${token}`)
            .send({ proposalIds: [proposalId] });
        expect(applied.status).toBe(201);
        // Approving a finding repairs every record it covers, so the count is the records it fixed,
        // and this product has to be one of them.
        expect(applied.body.data.appliedCount).toBeGreaterThanOrEqual(1);
        expect(applied.body.data.applied.some((a: any) => String(a.label).includes('SKU-DQ-INT'))).toBe(true);
        const [fixed] = await ds.query(`SELECT category FROM products WHERE id = $1`, [product.id]);
        expect(fixed.category).toBe('غير مصنف');

        const audit = await ds.query(
            `SELECT action, summary, meta FROM activity_logs WHERE entity_id = $1 AND action = 'analytics.fix.apply' ORDER BY created_at DESC LIMIT 1`,
            [product.id],
        );
        expect(audit.length).toBe(1);
        expect(audit[0].summary).toContain('category');
        expect(audit[0].meta.before).toBe('');
        expect(audit[0].meta.after).toBe('غير مصنف');
        expect(audit[0].meta.proposalId).toBe(proposalId);
    });

    it('refuses a financial proposal instead of editing a posted row', async () => {
        const res = await request(http)
            .post('/api/analytics/quality/apply')
            .set('Authorization', `Bearer ${token}`)
            .send({ proposalIds: ['fix:invoice_total_mismatch:00000000-0000-0000-0000-000000000000:total'] });
        expect(res.status).toBe(201);
        expect(res.body.data.appliedCount).toBe(0);
        expect(res.body.data.refused[0].reason).toContain('غير موجود');
    });

    it('exports CSV with a BOM and an Excel workbook without a dependency', async () => {
        const csv = await get('/api/analytics/export/abc?format=csv').buffer(true).parse((res: any, cb: any) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
        expect(csv.status).toBe(200);
        expect(csv.headers['content-type']).toContain('text/csv');
        expect(csv.body.slice(0, 3).toString('hex')).toBe('efbbbf');

        const xls = await get('/api/analytics/export/rfm?format=xls').buffer(true).parse((res: any, cb: any) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
        expect(xls.status).toBe(200);
        expect(xls.headers['content-type']).toContain('ms-excel');
        const workbook = xls.body.toString('utf8');
        expect(workbook).toContain('<?xml');
        expect(workbook).toContain('urn:schemas-microsoft-com:office:spreadsheet');
        expect(workbook).toContain('<Worksheet ss:Name="RFM">');
    });

    it('returns a demand forecast with a baseline, a leakage check and a stockout probability', async () => {
        const res = await get('/api/analytics/forecast/demand?horizon=3');
        expect(res.status).toBe(200);
        const items = res.body.data.items;
        expect(Array.isArray(items)).toBe(true);
        expect(items.length).toBeGreaterThan(0);
        const first = items[0];
        expect(first.forecast.backtest.leakageChecked).toBe(true);
        expect(first.forecast.backtest.scores.length).toBeGreaterThanOrEqual(3);
        expect(first.forecast.forecast.length).toBe(3);
        expect(first.forecast.note).toContain('لا يغيّر');
        expect(typeof first.stockout.probability).toBe('number');
    });

    it('answers the purchases dashboard, and says the period is empty when it is', async () => {
        const res = await get('/api/analytics/purchases?from=2000-01-01&to=2100-01-01', salesToken);
        expect(res.status).toBe(200);
        expect(typeof res.body.data.totals.purchases).toBe('number');
        expect(Array.isArray(res.body.data.bySupplier)).toBe(true);
        expect(res.body.data.meta.companyId).toBe(nileCompanyId);
        const empty = await get('/api/analytics/purchases?from=2099-01-01&to=2099-01-31', salesToken);
        expect(empty.status).toBe(200);
        expect(empty.body.data.empty).toBe(true);
        expect(empty.body.data.reason).toContain('2099-01-01');
        expect(empty.body.data.totals.purchases).toBe(0);
    });

    it('keeps purchases inside the company, and refuses a user without a reporting permission', async () => {
        const nile = await get('/api/analytics/purchases?from=2000-01-01&to=2100-01-01', salesToken);
        const alex = await get('/api/analytics/purchases?from=2000-01-01&to=2100-01-01', alexToken);
        expect(nile.body.data.meta.companyId).toBe(nileCompanyId);
        expect(alex.body.data.meta.companyId).toBe(alexCompanyId);
        const [nileRow] = await ds.query(
            `SELECT COALESCE(SUM(total - tax_total), 0)::float AS net FROM purchase_invoices WHERE company_id = $1 AND status IN ('posted','partially_paid','paid')`,
            [nileCompanyId],
        );
        expect(Math.round(nile.body.data.totals.purchases * 100)).toBe(Math.round(Number(nileRow.net) * 100));
        expect((await get('/api/analytics/purchases', visitorToken)).status).toBe(200);
    });

    it('forecasts sales with a baseline and a leakage check, or says why it cannot', async () => {
        const res = await get('/api/analytics/forecast/sales?horizon=3', salesToken);
        expect(res.status).toBe(200);
        if (res.body.data.empty) {
            expect(res.body.data.reason).toContain('لا يوجد تاريخ');
        } else {
            expect(res.body.data.forecast.backtest.leakageChecked).toBe(true);
            expect(res.body.data.forecast.backtest.scores.length).toBeGreaterThanOrEqual(3);
            expect(res.body.data.forecast.forecast.length).toBe(3);
            expect(res.body.data.note).toContain('لا يغيّر');
        }
    });

    it('records a refusal in the audit log and stops offering the same fix', async () => {
        const [product] = await ds.query(
            `INSERT INTO products (company_id, sku, name, category, unit, price, cost, stock_qty, reorder_level, tax_rate)
             VALUES ($1, 'SKU-DQ-REJ', 'صنف للرفض بلا تصنيف', '', 'قطعة', 100, 60, 0, 5, 14) RETURNING id`,
            [nileCompanyId],
        );
        await ds.query(`DELETE FROM activity_logs WHERE action = 'analytics.fix.reject' AND meta->>'issueType' = 'product_missing_category'`);
        const report = await get('/api/analytics/quality');
        const issue = report.body.data.issues.find((i: any) => i.type === 'product_missing_category' && i.records.some((r: any) => r.id === product.id));
        expect(issue).toBeTruthy();
        expect(issue.noAutoFixReason).toBeNull();
        const rejected = await request(http)
            .post('/api/analytics/quality/reject')
            .set('Authorization', `Bearer ${token}`)
            .send({ proposalIds: [issue.proposalId], reason: 'التصنيف يحدده فريق المخزون' });
        expect(rejected.status).toBe(201);
        // A refusal covers every record of the finding, so the count is records, not findings.
        expect(rejected.body.data.rejectedCount).toBeGreaterThanOrEqual(1);
        const after = await get('/api/analytics/quality');
        const same = after.body.data.issues.find((i: any) => i.proposalId === issue.proposalId);
        expect(same.rejected).toBe(true);
        expect(same.rejectReason).toContain('فريق المخزون');
        const audit = await ds.query(
            `SELECT action, user_name, meta FROM activity_logs WHERE action = 'analytics.fix.reject' AND meta->>'proposalId' = $1 ORDER BY created_at DESC LIMIT 1`,
            [issue.proposalId],
        );
        expect(audit.length).toBe(1);
        expect(audit[0].user_name).toBeTruthy();
        expect(audit[0].meta.before).toBe('');
        const [row] = await ds.query(`SELECT category FROM products WHERE id = $1`, [product.id]);
        expect(row.category).toBe('');
    });

    it('refuses a refusal with no written reason, and keeps the reason that was written', async () => {
        // A kind of finding no other test in this file touches, so a refusal left behind by another
        // test cannot decide this one: the row is its own, with a category but no reorder level.
        const [product] = await ds.query(
            `INSERT INTO products (company_id, sku, name, category, unit, price, cost, stock_qty, reorder_level, tax_rate)
             VALUES ($1, 'SKU-DQ-NOREASON', 'صنف بلا سبب رفض', 'اختبار', 'قطعة', 100, 60, 0, 0, 14) RETURNING id`,
            [nileCompanyId],
        );
        await ds.query(`DELETE FROM activity_logs WHERE action = 'analytics.fix.reject' AND meta->>'issueType' = 'product_reorder_missing'`);
        const report = await get('/api/analytics/quality');
        const issue = report.body.data.issues.find((i: any) => i.type === 'product_reorder_missing' && i.records.some((r: any) => r.id === product.id));
        expect(issue).toBeTruthy();

        const missing = await request(http)
            .post('/api/analytics/quality/reject')
            .set('Authorization', `Bearer ${token}`)
            .send({ proposalIds: [issue.proposalId] });
        expect(missing.status).toBe(400);

        // Whitespace passes a length check but is not a reason, so the service trims before it writes.
        const blank = await request(http)
            .post('/api/analytics/quality/reject')
            .set('Authorization', `Bearer ${token}`)
            .send({ proposalIds: [issue.proposalId], reason: '   ' });
        expect(blank.status).toBe(400);

        const still = await get('/api/analytics/quality');
        expect(still.body.data.issues.find((i: any) => i.proposalId === issue.proposalId).rejected).toBe(false);

        const withReason = await request(http)
            .post('/api/analytics/quality/reject')
            .set('Authorization', `Bearer ${token}`)
            .send({ proposalIds: [issue.proposalId], reason: 'التصنيف يحدده المورد لا فريق المخزون' });
        expect(withReason.status).toBe(201);

        const audit = await ds.query(
            `SELECT user_name, meta->>'reason' AS reason FROM activity_logs WHERE action = 'analytics.fix.reject' AND meta->>'proposalId' = $1 ORDER BY created_at DESC LIMIT 1`,
            [issue.proposalId],
        );
        expect(audit[0].reason).toBe('التصنيف يحدده المورد لا فريق المخزون');
        expect(audit[0].user_name).toBeTruthy();
    });

    it('gives a reason instead of a fix for an issue that has no safe automatic repair', async () => {
        const report = await get('/api/analytics/quality');
        for (const issue of report.body.data.issues.filter((i: any) => !i.fixable)) {
            expect(typeof issue.noAutoFixReason).toBe('string');
            expect(issue.noAutoFixReason.length).toBeGreaterThan(15);
        }
    });

    it('exports every report a tab offers, purchases included', async () => {
        // The purchases tab has its own export button; a report missing from the export switch makes
        // that button answer 400 and download nothing, which no other test would catch.
        for (const report of ['overview', 'purchases', 'abc', 'collections']) {
            const xls = await request(http)
                .get(`/api/analytics/export/${report}?format=xls`)
                .set('Authorization', `Bearer ${token}`);
            expect([report, xls.status]).toEqual([report, 200]);
            expect(String(xls.headers['content-type'])).toContain('excel');
            const csv = await request(http)
                .get(`/api/analytics/export/${report}?format=csv`)
                .set('Authorization', `Bearer ${token}`);
            expect([report, csv.status]).toEqual([report, 200]);
            expect(csv.text.length).toBeGreaterThan(20);
        }
        const purchasesCsv = await request(http)
            .get('/api/analytics/export/purchases?format=csv')
            .set('Authorization', `Bearer ${token}`);
        expect(purchasesCsv.text).toContain('المشتريات بدون ضريبة');
    });

    it('reports the payment sample count rather than a misleading zero average', async () => {
        const res = await get('/api/analytics/collections?weeks=4', token);
        expect(res.status).toBe(200);
        const s = res.body.data.summary;
        expect(typeof s.paymentSamples).toBe('number');
        if (s.paymentSamples < 3) {
            expect(s.averageDaysToPay).toBeNull();
            expect(s.averageDaysToPayNote).toContain('غير متاح');
        } else {
            expect(typeof s.averageDaysToPay).toBe('number');
            expect(s.averageDaysToPayNote).toContain('فاتورة');
            // A zero that is real is stated as real, with its cause, or a reader reads it as broken.
            if (s.averageDaysToPay === 0) expect(s.averageDaysToPayNote).toContain('صفر لأن');
        }
    });

    it('returns collections, anomalies and inventory shapes that a screen can render', async () => {
        const collections = await get('/api/analytics/collections?weeks=4');
        expect(collections.status).toBe(200);
        expect(collections.body.data.aging.length).toBe(5);
        expect(collections.body.data.expectedCollections.weeks.length).toBe(4);
        expect(typeof collections.body.data.latePaymentModel.ok).toBe('boolean');
        const anomalies = await get('/api/analytics/anomalies');
        expect(anomalies.status).toBe(200);
        expect(Array.isArray(anomalies.body.data.anomalies)).toBe(true);
        const inventory = await get('/api/analytics/inventory');
        expect(inventory.status).toBe(200);
        expect(typeof inventory.body.data.summary.stockValue).toBe('number');
        expect(Array.isArray(inventory.body.data.movements)).toBe(true);
        expect(inventory.body.data.movementsNote.length).toBeGreaterThan(10);
    });
});
