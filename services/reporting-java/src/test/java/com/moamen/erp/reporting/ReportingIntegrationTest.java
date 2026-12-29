package com.moamen.erp.reporting;

import com.moamen.erp.reporting.domain.ReportPeriod;
import com.moamen.erp.reporting.domain.SalesSummary;
import com.moamen.erp.reporting.domain.StockValuation;
import com.moamen.erp.reporting.domain.TrialBalance;
import com.moamen.erp.reporting.service.ReportService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Runs against the ERP's own PostgreSQL database, seeded by the NestJS API, so the SQL in this
 * module is checked against the schema it reads in production instead of a fixture that drifts
 * from it. CI turns it on with ERP_TEST_DB=1.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@EnabledIfEnvironmentVariable(named = "ERP_TEST_DB", matches = "1")
class ReportingIntegrationTest {

    @Autowired
    private ReportService service;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private TestRestTemplate http;

    @LocalServerPort
    private int port;

    private UUID firstCompany() {
        return UUID.fromString(jdbc.queryForObject("SELECT id::text FROM companies ORDER BY created_at LIMIT 1", String.class));
    }

    private static ReportPeriod widePeriod() {
        return ReportPeriod.of(LocalDate.of(2000, 1, 1), LocalDate.now(), 366 * 30);
    }

    @Test
    void theHealthEndpointAnswersFromTheRealDatabase() {
        Map<?, ?> body = http.getForObject("http://127.0.0.1:" + port + "/api/reports/health", Map.class);

        assertThat(body).isNotNull();
        assertThat(body.get("ok")).isEqualTo(true);
        assertThat(((Number) ((Map<?, ?>) body.get("database")).get("companies")).longValue()).isGreaterThan(0);
    }

    @Test
    void theTrialBalanceMatchesThePostedJournalsInTheDatabase() {
        UUID company = firstCompany();

        TrialBalance balance = service.trialBalance(company, widePeriod());

        Map<String, Object> truth = jdbc.queryForMap("""
                SELECT COALESCE(SUM(l.debit), 0)::numeric(14,2)  AS debit,
                       COALESCE(SUM(l.credit), 0)::numeric(14,2) AS credit
                FROM journal_lines l
                JOIN journal_entries e ON e.id = l.entry_id
                WHERE e.company_id = ?::uuid AND e.status = 'posted'
                """, company.toString());

        assertThat(balance.lines()).isNotEmpty();
        assertThat(balance.totalDebit()).isEqualByComparingTo((BigDecimal) truth.get("debit"));
        assertThat(balance.totalCredit()).isEqualByComparingTo((BigDecimal) truth.get("credit"));
    }

    @Test
    void theSalesSummaryCountsTheSeededInvoices() {
        UUID company = firstCompany();

        SalesSummary summary = service.salesSummary(company, widePeriod());
        Long expected = jdbc.queryForObject(
                "SELECT COUNT(*)::bigint FROM invoices WHERE company_id = ?::uuid AND status <> 'cancelled'",
                Long.class, company.toString());

        assertThat(summary.invoiceCount()).isEqualTo(expected);
        assertThat(summary.total()).isEqualByComparingTo(jdbc.queryForObject(
                "SELECT COALESCE(SUM(total),0)::numeric(14,2) FROM invoices WHERE company_id = ?::uuid AND status <> 'cancelled'",
                BigDecimal.class, company.toString()));
    }

    @Test
    void theStockValuationIsTheSumOfQuantityTimesCost() {
        UUID company = firstCompany();

        StockValuation valuation = service.stockValuation(company);
        BigDecimal expected = jdbc.queryForObject(
                "SELECT COALESCE(SUM(stock_qty * cost),0)::numeric(14,2) FROM products WHERE company_id = ?::uuid AND is_active = true",
                BigDecimal.class, company.toString());

        assertThat(valuation.lines()).isNotEmpty();
        assertThat(valuation.totalValue()).isEqualByComparingTo(expected);
    }
}
