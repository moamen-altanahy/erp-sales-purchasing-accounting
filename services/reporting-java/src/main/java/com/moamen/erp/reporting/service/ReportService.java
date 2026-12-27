package com.moamen.erp.reporting.service;

import com.moamen.erp.reporting.domain.ReportPeriod;
import com.moamen.erp.reporting.domain.SalesSummary;
import com.moamen.erp.reporting.domain.StockValuation;
import com.moamen.erp.reporting.domain.StockValuationLine;
import com.moamen.erp.reporting.domain.TrialBalance;
import com.moamen.erp.reporting.domain.TrialBalanceLine;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Read-only queries against the ERP schema the NestJS API owns.
 *
 * Every query is parameterised, every sum is cast to numeric(14,2) in the database so the
 * money never passes through a floating-point type, and every statement is a SELECT.
 */
@Service
public class ReportService {

    private static final String TRIAL_BALANCE_SQL = """
            SELECT a.id::text AS account_id,
                   a.code      AS code,
                   a.name      AS name,
                   a.type      AS type,
                   COALESCE(t.debit, 0)::numeric(14,2)  AS debit,
                   COALESCE(t.credit, 0)::numeric(14,2) AS credit
            FROM accounts a
            LEFT JOIN (
                SELECT l.account_id,
                       SUM(l.debit)  AS debit,
                       SUM(l.credit) AS credit
                FROM journal_lines l
                JOIN journal_entries e ON e.id = l.entry_id
                WHERE e.company_id = ?::uuid
                  AND e.status = 'posted'
                  AND e.date BETWEEN ? AND ?
                GROUP BY l.account_id
            ) t ON t.account_id = a.id
            WHERE a.company_id = ?::uuid
              AND a.is_group = false
              AND a.is_active = true
            ORDER BY a.code
            """;

    private static final String SALES_TOTALS_SQL = """
            SELECT COUNT(*)::bigint                              AS invoice_count,
                   COALESCE(SUM(subtotal), 0)::numeric(14,2)     AS subtotal,
                   COALESCE(SUM(tax_total), 0)::numeric(14,2)    AS tax,
                   COALESCE(SUM(total), 0)::numeric(14,2)        AS total,
                   COALESCE(SUM(paid_amount), 0)::numeric(14,2)  AS paid,
                   COALESCE(SUM(total - paid_amount - returned_amount), 0)::numeric(14,2) AS outstanding
            FROM invoices
            WHERE company_id = ?::uuid
              AND date BETWEEN ? AND ?
              AND status <> 'cancelled'
            """;

    private static final String SALES_BY_STATUS_SQL = """
            SELECT status,
                   COUNT(*)::bigint                     AS invoices,
                   COALESCE(SUM(total), 0)::numeric(14,2) AS total
            FROM invoices
            WHERE company_id = ?::uuid
              AND date BETWEEN ? AND ?
              AND status <> 'cancelled'
            GROUP BY status
            ORDER BY status
            """;

    private static final String STOCK_VALUATION_SQL = """
            SELECT p.id::text AS product_id,
                   p.sku      AS sku,
                   p.name     AS name,
                   p.stock_qty::numeric(14,3) AS stock_qty,
                   p.cost::numeric(14,2)      AS unit_cost,
                   (p.stock_qty * p.cost)::numeric(14,2) AS value
            FROM products p
            WHERE p.company_id = ?::uuid
              AND p.is_active = true
            ORDER BY value DESC, p.sku
            """;

    private final JdbcTemplate jdbc;
    private final TrialBalanceCalculator calculator;

    public ReportService(JdbcTemplate jdbc, TrialBalanceCalculator calculator) {
        this.jdbc = jdbc;
        this.calculator = calculator;
    }

    public TrialBalance trialBalance(UUID companyId, ReportPeriod period) {
        List<TrialBalanceLine> lines = jdbc.query(TRIAL_BALANCE_SQL,
                (rs, rowNum) -> {
                    BigDecimal debit = rs.getBigDecimal("debit");
                    BigDecimal credit = rs.getBigDecimal("credit");
                    return new TrialBalanceLine(
                            rs.getString("account_id"),
                            rs.getString("code"),
                            rs.getString("name"),
                            rs.getString("type"),
                            debit == null ? BigDecimal.ZERO : debit,
                            credit == null ? BigDecimal.ZERO : credit,
                            (debit == null ? BigDecimal.ZERO : debit)
                                    .subtract(credit == null ? BigDecimal.ZERO : credit));
                },
                companyId.toString(), period.from(), period.to(), companyId.toString());
        return calculator.build(companyId.toString(), period, lines);
    }

    public SalesSummary salesSummary(UUID companyId, ReportPeriod period) {
        Map<String, Long> countByStatus = new LinkedHashMap<>();
        Map<String, BigDecimal> totalByStatus = new LinkedHashMap<>();

        jdbc.query(SALES_BY_STATUS_SQL, rs -> {
            countByStatus.put(rs.getString("status"), rs.getLong("invoices"));
            totalByStatus.put(rs.getString("status"), rs.getBigDecimal("total"));
        }, companyId.toString(), period.from(), period.to());

        return jdbc.queryForObject(SALES_TOTALS_SQL,
                (rs, rowNum) -> new SalesSummary(
                        companyId.toString(),
                        period.from(),
                        period.to(),
                        rs.getLong("invoice_count"),
                        rs.getBigDecimal("subtotal"),
                        rs.getBigDecimal("tax"),
                        rs.getBigDecimal("total"),
                        rs.getBigDecimal("paid"),
                        rs.getBigDecimal("outstanding"),
                        countByStatus,
                        totalByStatus),
                companyId.toString(), period.from(), period.to());
    }

    public StockValuation stockValuation(UUID companyId) {
        List<StockValuationLine> lines = jdbc.query(STOCK_VALUATION_SQL,
                (rs, rowNum) -> new StockValuationLine(
                        rs.getString("product_id"),
                        rs.getString("sku"),
                        rs.getString("name"),
                        rs.getBigDecimal("stock_qty"),
                        rs.getBigDecimal("unit_cost"),
                        rs.getBigDecimal("value")),
                companyId.toString());
        BigDecimal total = lines.stream()
                .map(StockValuationLine::value)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new StockValuation(companyId.toString(), lines,
                TrialBalanceCalculator.money(total), lines.size());
    }

    /** One round trip that proves the database answers and the ERP schema is the one expected. */
    public long ping() {
        Long companies = jdbc.queryForObject("SELECT COUNT(*)::bigint FROM companies", Long.class);
        return companies == null ? 0L : companies;
    }
}
