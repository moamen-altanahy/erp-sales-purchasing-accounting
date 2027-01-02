import { Inject, Injectable } from '@nestjs/common';

import { DataSource } from 'typeorm';
import { AccountingService } from '../accounting/accounting.service';
import Redis from 'ioredis';
import { REDIS } from '../../database/database.module';

@Injectable()
export class ReportsService {

    constructor(
        private ds: DataSource,
        private accounting: AccountingService,
        @Inject(REDIS) private redis: Redis,
    ) {}

    private async cached<T>(
        key: string,
        ttlSeconds: number,
        fn: () => Promise<T>,

    ): Promise<T> {
        const value = await this.redis.get(key);
        if (value) return JSON.parse(value);
        const result = await fn();

        await this.redis.set(key, JSON.stringify(result), 'EX', ttlSeconds);
        return result;
    }

    async dashboard(companyId: string) {
        return this.cached(`dashboard:${companyId}`, 60, async () => {
            const [totals] = await this.ds.query(

                `
                SELECT
                    COALESCE(SUM(total) FILTER (
                       WHERE status IN ('posted','partially_paid','paid')

                           AND date >= date_trunc('month', CURRENT_DATE)
                    ), 0)::float AS "monthlySales",
                    COALESCE(SUM(total - paid_amount - returned_amount) FILTER (
                       WHERE status IN ('posted','partially_paid')

                    ), 0)::float AS "receivables",
                    COUNT(*) FILTER (
                       WHERE status IN ('posted','partially_paid','paid')
                           AND date >= date_trunc('month', CURRENT_DATE)

         )::int AS "monthlyInvoices",
         COUNT(DISTINCT customer_id) FILTER (
           WHERE status IN ('posted','partially_paid','paid')
               AND date >= date_trunc('month', CURRENT_DATE)

         )::int AS "activeCustomers"
    FROM invoices
    WHERE company_id = $1
    `,

    [companyId],
);

const dailySales = await this.ds.query(

    `
    SELECT
         TO_CHAR(day, 'YYYY-MM-DD') AS date,
         COALESCE(SUM(i.total), 0)::float AS total
    FROM generate_series(
         CURRENT_DATE - INTERVAL '29 days',
         CURRENT_DATE,

         INTERVAL '1 day'
    ) day
    LEFT JOIN invoices i
         ON i.company_id = $1

        AND i.date = day::date
        AND i.status IN ('posted','partially_paid','paid')
    GROUP BY day
    ORDER BY day

    `,
    [companyId],
);

const topProducts = await this.ds.query(
    `
    SELECT
         p.id,
         p.name,
         p.sku,
         SUM(ii.quantity)::float AS quantity,

         SUM(ii.line_total)::float AS sales
    FROM invoice_items ii
    JOIN invoices i ON i.id = ii.invoice_id
    JOIN products p ON p.id = ii.product_id

    WHERE i.company_id = $1

         AND i.status IN ('posted','partially_paid','paid')
         -- The same rolling 30-day window the daily chart uses. With the calendar month the top
         -- list was empty or one row for the first days of a month while the chart beside it drew
         -- a month of trading, and a trial session opened on the 2nd looked like a dead company.
         AND i.date >= CURRENT_DATE - INTERVAL '29 days'
         AND i.date <= CURRENT_DATE
    GROUP BY p.id, p.name, p.sku
    ORDER BY sales DESC

    LIMIT 5
    `,
    [companyId],
);

const recentInvoices = await this.ds.query(
    `
    SELECT

         i.id,
         i.number,
         i.date,
         i.total::float,

         i.paid_amount::float AS "paidAmount",
         i.status,
         c.name AS "customerName"
    FROM invoices i
    JOIN customers c ON c.id = i.customer_id
    WHERE i.company_id = $1
    ORDER BY i.created_at DESC

    LIMIT 8
    `,
    [companyId],
);

const [stock] = await this.ds.query(
    `
    SELECT COUNT(*)::int AS "lowStockCount"

    FROM products
    WHERE company_id = $1
         AND is_active = true
         AND stock_qty <= reorder_level
    `,

    [companyId],
);

return {
    ...totals,
    ...stock,

    dailySales,

            topProducts,
            recentInvoices,
        };
    });
}

async salesSummary(companyId: string, from: string, to: string) {
    return this.cached(

        `sales:${companyId}:${from}:${to}`,
        120,
        async () => {
            const [summary] = await this.ds.query(

                 `
                 SELECT
                      COUNT(*)::int AS "invoiceCount",
                      COALESCE(SUM(subtotal), 0)::float AS subtotal,

                      COALESCE(SUM(discount), 0)::float AS discount,
                      COALESCE(SUM(tax_total), 0)::float AS tax,
                      COALESCE(SUM(total), 0)::float AS total,
                      COALESCE(SUM(paid_amount), 0)::float AS paid,
                      COALESCE(SUM(total - paid_amount - returned_amount), 0)::float AS outstanding,
                      COALESCE(AVG(total), 0)::float AS "averageInvoice"
                 FROM invoices

                 WHERE company_id = $1
                      AND date BETWEEN $2 AND $3
                      AND status IN ('posted','partially_paid','paid')
                 `,

                 [companyId, from, to],
            );

            const byDay = await this.ds.query(

                 `
                 SELECT
                      date,
                      COUNT(*)::int AS invoices,
                      SUM(total)::float AS sales

                 FROM invoices
                 WHERE company_id = $1
                      AND date BETWEEN $2 AND $3
                      AND status IN ('posted','partially_paid','paid')
                 GROUP BY date
                 ORDER BY date

                 `,

                  [companyId, from, to],
             );

             return { summary, byDay };
         },
    );
}

async salesByProduct(companyId: string, from: string, to: string) {
    return this.ds.query(
         `
         SELECT

             p.id,
             p.sku,
             p.name,
             p.category,

             SUM(ii.quantity)::float AS quantity,
             SUM(ii.quantity * ii.unit_price)::float AS "grossSales",
             SUM(ii.discount_amount)::float AS discount,
             SUM(ii.tax_amount)::float AS tax,
             SUM(ii.line_total)::float AS "netSales",

             SUM(ii.quantity * ii.unit_cost)::float AS cost,
             (
                  SUM(ii.line_total - ii.tax_amount) -
                  SUM(ii.quantity * ii.unit_cost)
             )::float AS profit
         FROM invoice_items ii

         JOIN invoices i ON i.id = ii.invoice_id
         JOIN products p ON p.id = ii.product_id
         WHERE i.company_id = $1
             AND i.date BETWEEN $2 AND $3

             AND i.status IN ('posted','partially_paid','paid')
         GROUP BY p.id, p.sku, p.name, p.category
         ORDER BY "netSales" DESC
         `,
         [companyId, from, to],

    );
}

async salesByCustomer(companyId: string, from: string, to: string) {

    return this.ds.query(
         `
         SELECT

             c.id,
             c.code,

             c.name,
             COUNT(i.id)::int AS invoices,
             SUM(i.total)::float AS sales,
             SUM(i.paid_amount)::float AS paid,

             SUM(i.total - i.paid_amount - i.returned_amount)::float AS outstanding
         FROM invoices i
         JOIN customers c ON c.id = i.customer_id
         WHERE i.company_id = $1
             AND i.date BETWEEN $2 AND $3
             AND i.status IN ('posted','partially_paid','paid')

         GROUP BY c.id, c.code, c.name
         ORDER BY sales DESC
         `,
         [companyId, from, to],

    );
}

async profitAndLoss(companyId: string, from: string, to: string) {
        // A report asked for without a period used to come back with every revenue row at zero,
        // because BETWEEN NULL AND NULL matches nothing - a reader could not tell that from a
        // company that sold nothing. The period defaults to the current month and is echoed back.
        const today = new Date().toISOString().slice(0, 10);
        const first = today.slice(0, 8) + '01';
        const period = { from: from || first, to: to || today };
        const report = await this.accounting.incomeStatement(companyId, period.from, period.to);
        return { ...report, ...period };
    }

    async customerAging(companyId: string) {

    return this.ds.query(
         `
         SELECT
             c.id,
             c.code,

             c.name,
             SUM(
                CASE WHEN CURRENT_DATE - i.due_date <= 0
                THEN i.total - i.paid_amount - i.returned_amount ELSE 0 END

             )::float AS current,
             SUM(
                CASE WHEN CURRENT_DATE - i.due_date BETWEEN 1 AND 30
                THEN i.total - i.paid_amount - i.returned_amount ELSE 0 END

             )::float AS "days1To30",
             SUM(
                CASE WHEN CURRENT_DATE - i.due_date BETWEEN 31 AND 60
                THEN i.total - i.paid_amount - i.returned_amount ELSE 0 END
             )::float AS "days31To60",
             SUM(
                CASE WHEN CURRENT_DATE - i.due_date BETWEEN 61 AND 90

                THEN i.total - i.paid_amount - i.returned_amount ELSE 0 END
             )::float AS "days61To90",
             SUM(
                CASE WHEN CURRENT_DATE - i.due_date > 90

                THEN i.total - i.paid_amount - i.returned_amount ELSE 0 END
             )::float AS "over90",
             SUM(i.total - i.paid_amount - i.returned_amount)::float AS total

             FROM invoices i
             JOIN customers c ON c.id = i.customer_id

             WHERE i.company_id = $1
                AND i.status IN ('posted','partially_paid')
             GROUP BY c.id, c.code, c.name
             HAVING SUM(i.total - i.paid_amount - i.returned_amount) > 0

             ORDER BY total DESC
             `,
             [companyId],
        );

    }
}
