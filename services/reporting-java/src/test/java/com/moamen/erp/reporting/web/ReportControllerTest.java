package com.moamen.erp.reporting.web;

import com.moamen.erp.reporting.config.ReportingProperties;
import com.moamen.erp.reporting.domain.SalesSummary;
import com.moamen.erp.reporting.domain.StockValuation;
import com.moamen.erp.reporting.domain.StockValuationLine;
import com.moamen.erp.reporting.domain.TrialBalance;
import com.moamen.erp.reporting.domain.TrialBalanceLine;
import com.moamen.erp.reporting.service.ReportService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ReportController.class)
@Import({ApiKeyFilter.class, RequestIdFilter.class})
@EnableConfigurationProperties(ReportingProperties.class)
@TestPropertySource(properties = {"reporting.api-key=test-key", "reporting.max-period-days=366"})
class ReportControllerTest {

    private static final String COMPANY = "11111111-1111-1111-1111-111111111111";

    @Autowired
    private MockMvc mvc;

    @MockBean
    private ReportService service;

    @Test
    void aReportWithoutTheKeyIsRefused() throws Exception {
        mvc.perform(get("/api/reports/trial-balance")
                        .param("companyId", COMPANY)
                        .param("from", "2026-01-01")
                        .param("to", "2026-01-31"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("X-Report-Key required"));
    }

    @Test
    void theHealthEndpointStaysOpenForMonitoring() throws Exception {
        given(service.ping()).willReturn(2L);

        mvc.perform(get("/api/reports/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true))
                .andExpect(jsonPath("$.database.companies").value(2));
    }

    @Test
    void theTrialBalanceIsServedAsJson() throws Exception {
        given(service.trialBalance(eq(UUID.fromString(COMPANY)), any())).willReturn(new TrialBalance(
                COMPANY, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31),
                List.of(new TrialBalanceLine("a1", "1000", "Cash", "asset",
                        new BigDecimal("500.00"), BigDecimal.ZERO, new BigDecimal("500.00"))),
                new BigDecimal("500.00"), new BigDecimal("500.00"), new BigDecimal("0.00"), true, 1));

        mvc.perform(get("/api/reports/trial-balance")
                        .header("X-Report-Key", "test-key")
                        .param("companyId", COMPANY)
                        .param("from", "2026-01-01")
                        .param("to", "2026-01-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.balanced").value(true))
                .andExpect(jsonPath("$.lines[0].code").value("1000"))
                .andExpect(jsonPath("$.totalDebit").value(500.00));
    }

    @Test
    void aReversedPeriodIsABadRequest() throws Exception {
        mvc.perform(get("/api/reports/sales-summary")
                        .header("X-Report-Key", "test-key")
                        .param("companyId", COMPANY)
                        .param("from", "2026-02-01")
                        .param("to", "2026-01-01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").exists());
    }

    @Test
    void aMalformedCompanyIdIsABadRequest() throws Exception {
        mvc.perform(get("/api/reports/stock-valuation")
                        .header("X-Report-Key", "test-key")
                        .param("companyId", "not-a-uuid"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void theSalesSummaryIsServedAsJson() throws Exception {
        given(service.salesSummary(eq(UUID.fromString(COMPANY)), any())).willReturn(new SalesSummary(
                COMPANY, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31), 3,
                new BigDecimal("1000.00"), new BigDecimal("140.00"), new BigDecimal("1140.00"),
                new BigDecimal("500.00"), new BigDecimal("640.00"),
                Map.of("posted", 2L, "paid", 1L),
                Map.of("posted", new BigDecimal("760.00"), "paid", new BigDecimal("380.00"))));

        mvc.perform(get("/api/reports/sales-summary")
                        .header("X-Report-Key", "test-key")
                        .param("companyId", COMPANY)
                        .param("from", "2026-01-01")
                        .param("to", "2026-01-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.invoiceCount").value(3))
                .andExpect(jsonPath("$.outstanding").value(640.00))
                .andExpect(jsonPath("$.countByStatus.posted").value(2));
    }

    @Test
    void theStockValuationIsServedAsJson() throws Exception {
        given(service.stockValuation(UUID.fromString(COMPANY))).willReturn(new StockValuation(
                COMPANY,
                List.of(new StockValuationLine("p1", "SKU-1", "Widget", new BigDecimal("10.000"),
                        new BigDecimal("25.00"), new BigDecimal("250.00"))),
                new BigDecimal("250.00"), 1));

        mvc.perform(get("/api/reports/stock-valuation")
                        .header("X-Report-Key", "test-key")
                        .param("companyId", COMPANY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalValue").value(250.00))
                .andExpect(jsonPath("$.lines[0].sku").value("SKU-1"));
    }
}
