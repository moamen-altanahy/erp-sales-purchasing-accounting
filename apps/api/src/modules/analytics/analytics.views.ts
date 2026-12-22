/**
 * The read-only analytics layer.
 *
 * These are plain Postgres views in their own schema: they project the ERP tables and never write.
 * A plain view costs nothing at posting time (no refresh, no triggers, no extra columns on the
 * operational tables), and every query the API runs filters on company_id, so the layer inherits
 * the same isolation as the rest of the system.
 *
 * They are created idempotently at boot (and by a migration for deployments where synchronise is
 * off), so a database that predates this module gets them without a manual step.
 */
export const ANALYTICS_VIEWS_SQL: string[] = [
  `CREATE SCHEMA IF NOT EXISTS analytics`,

  // Every sales invoice, whatever its status, for data-quality checks that must see drafts too.
  `CREATE OR REPLACE VIEW analytics.v_invoices AS
   SELECT i.company_id, i.id, i.number, i.customer_id, c.code AS customer_code, c.name AS customer_name,
          i.date, i.due_date, i.status,
          i.subtotal::float AS subtotal, i.discount::float AS discount, i.tax_total::float AS tax_total,
          i.total::float AS total, i.paid_amount::float AS paid_amount, i.returned_amount::float AS returned_amount,
          (i.total - i.tax_total)::float AS net_total, i.posted_at
   FROM invoices i
   LEFT JOIN customers c ON c.id = i.customer_id`,

  // Posted sales lines with the cost snapshot, the return that belongs to each line, and the
  // customer/product attributes the dashboards filter on.
  `CREATE OR REPLACE VIEW analytics.v_sales_lines AS
   SELECT i.company_id, i.id AS invoice_id, i.number AS invoice_number, i.date, i.due_date, i.status,
          i.customer_id, c.code AS customer_code, c.name AS customer_name,
          l.id AS line_id, l.product_id, p.sku, p.name AS product_name,
          COALESCE(NULLIF(p.category, ''), 'غير مصنف') AS category,
          l.quantity::float AS quantity, l.unit_price::float AS unit_price, l.unit_cost::float AS unit_cost,
          (l.line_total - l.tax_amount)::float AS net, l.tax_amount::float AS tax,
          (l.quantity * l.unit_cost)::float AS cost,
          l.returned_qty::float AS returned_qty,
          COALESCE(r.returned_net, 0)::float AS returned_net,
          COALESCE(r.returned_cost, 0)::float AS returned_cost,
          (l.quantity * l.unit_price - (l.line_total - l.tax_amount))::float AS discount
   FROM invoices i
   JOIN invoice_items l ON l.invoice_id = i.id
   LEFT JOIN products p ON p.id = l.product_id
   LEFT JOIN customers c ON c.id = i.customer_id
   LEFT JOIN (
     SELECT invoice_item_id, SUM(net) AS returned_net, SUM(quantity * unit_cost) AS returned_cost
     FROM sales_return_items GROUP BY invoice_item_id
   ) r ON r.invoice_item_id = l.id
   WHERE i.status IN ('posted', 'partially_paid', 'paid', 'returned')`,

  `CREATE OR REPLACE VIEW analytics.v_sales_returns AS
   SELECT r.company_id, r.id, r.number, r.invoice_id, r.customer_id, r.date,
          r.net_total::float AS net_total, r.tax_total::float AS tax_total, r.total::float AS total
   FROM sales_returns r`,

  `CREATE OR REPLACE VIEW analytics.v_payments AS
   SELECT p.company_id, p.id, p.number, p.invoice_id, p.customer_id, p.date,
          p.amount::float AS amount, p.payment_method, p.is_cancelled
   FROM payments p`,

  `CREATE OR REPLACE VIEW analytics.v_purchases AS
   SELECT pi.company_id, pi.id, pi.number, pi.supplier_id, s.name AS supplier_name, pi.date, pi.due_date,
          pi.status, pi.subtotal::float AS subtotal, pi.tax_total::float AS tax_total, pi.total::float AS total,
          pi.paid_amount::float AS paid_amount
   FROM purchase_invoices pi
   LEFT JOIN suppliers s ON s.id = pi.supplier_id`,

  `CREATE OR REPLACE VIEW analytics.v_purchase_lines AS
   SELECT pi.company_id, pi.id AS purchase_id, pi.number AS purchase_number, pi.date, pi.status,
          pi.supplier_id, s.name AS supplier_name, l.product_id, p.sku, p.name AS product_name,
          COALESCE(NULLIF(p.category, ''), 'غير مصنف') AS category,
          l.quantity::float AS quantity, l.unit_cost::float AS unit_cost,
          (l.quantity * l.unit_cost)::float AS net, l.tax_amount::float AS tax
   FROM purchase_invoices pi
   JOIN purchase_items l ON l.purchase_id = pi.id
   LEFT JOIN products p ON p.id = l.product_id
   LEFT JOIN suppliers s ON s.id = pi.supplier_id
   WHERE pi.status IN ('posted', 'partially_paid', 'paid')`,

  `CREATE OR REPLACE VIEW analytics.v_products AS
   SELECT p.company_id, p.id, p.sku, p.name, COALESCE(NULLIF(p.category, ''), 'غير مصنف') AS category,
          p.price::float AS price, p.cost::float AS cost, p.stock_qty::float AS stock_qty,
          p.reorder_level::float AS reorder_level, p.is_active, p.created_at
   FROM products p`,

  `CREATE OR REPLACE VIEW analytics.v_customers AS
   SELECT c.company_id, c.id, c.code, c.name, c.phone, c.email, c.credit_limit::float AS credit_limit, c.created_at
   FROM customers c`,

  `CREATE OR REPLACE VIEW analytics.v_stock_movements AS
   SELECT m.company_id, m.id, m.product_id, m.type, m.quantity::float AS quantity, m.unit_cost::float AS unit_cost,
          m.balance_after::float AS balance_after, m.ref_type, m.ref_id, m.date
   FROM inventory_movements m`,

  // One row per journal entry with its own line totals, so a balance check is a single comparison.
  `CREATE OR REPLACE VIEW analytics.v_entries_balanced AS
   SELECT e.company_id, e.id, e.number, e.date, e.status, e.source_type, e.source_id,
          e.total_debit::float AS total_debit, e.total_credit::float AS total_credit,
          COALESCE(SUM(l.debit), 0)::float AS sum_debit,
          COALESCE(SUM(l.credit), 0)::float AS sum_credit,
          COUNT(l.id)::int AS line_count
   FROM journal_entries e
   LEFT JOIN journal_lines l ON l.entry_id = e.id
   GROUP BY e.company_id, e.id, e.number, e.date, e.status, e.source_type, e.source_id, e.total_debit, e.total_credit`,

  // The daily grain the trend charts and the anomaly detector read; keeping it a view means the
  // dashboards do not re-aggregate line by line on every request.
  `CREATE OR REPLACE VIEW analytics.v_daily_sales AS
   SELECT i.company_id, i.date AS day,
          SUM(l.line_total - l.tax_amount)::float AS net,
          SUM(l.quantity * l.unit_cost)::float AS cost,
          COUNT(DISTINCT i.id)::int AS invoices,
          SUM(l.tax_amount)::float AS tax
   FROM invoices i
   JOIN invoice_items l ON l.invoice_id = i.id
   WHERE i.status IN ('posted', 'partially_paid', 'paid', 'returned')
   GROUP BY i.company_id, i.date`,
  // Every invoice line whatever the invoice status: the data-quality checks must see drafts too.
  `CREATE OR REPLACE VIEW analytics.v_invoice_lines_all AS
   SELECT i.company_id, i.id AS invoice_id, i.number AS invoice_number, i.date, i.status, i.customer_id,
          l.id AS line_id, l.product_id, l.quantity::float AS quantity, l.unit_price::float AS unit_price,
          l.unit_cost::float AS unit_cost, l.discount_amount::float AS discount_amount,
          l.allocated_discount::float AS allocated_discount, l.tax_amount::float AS tax_amount,
          l.line_total::float AS line_total, l.returned_qty::float AS returned_qty
   FROM invoices i
   JOIN invoice_items l ON l.invoice_id = i.id`,
];
