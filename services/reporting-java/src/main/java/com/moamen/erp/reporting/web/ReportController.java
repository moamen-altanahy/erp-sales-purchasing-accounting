package com.moamen.erp.reporting.web;

import com.moamen.erp.reporting.config.ReportingProperties;
import com.moamen.erp.reporting.domain.ReportPeriod;
import com.moamen.erp.reporting.domain.SalesSummary;
import com.moamen.erp.reporting.domain.StockValuation;
import com.moamen.erp.reporting.domain.TrialBalance;
import com.moamen.erp.reporting.service.ReportService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * The reporting API. Reads only: nothing here writes to the ERP database.
 *
 * GET /api/reports/health
 * GET /api/reports/trial-balance?companyId=&from=&to=
 * GET /api/reports/sales-summary?companyId=&from=&to=
 * GET /api/reports/stock-valuation?companyId=
 */
@RestController
@RequestMapping("/api/reports")
public class ReportController {

    private final ReportService service;
    private final ReportingProperties properties;

    public ReportController(ReportService service, ReportingProperties properties) {
        this.service = service;
        this.properties = properties;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("service", "erp-reporting-service");
        payload.put("version", "1.0.0");
        payload.put("time", Instant.now().toString());
        long started = System.nanoTime();
        try {
            long companies = service.ping();
            payload.put("ok", true);
            payload.put("database", Map.of(
                    "ok", true,
                    "companies", companies,
                    "latencyMs", (System.nanoTime() - started) / 1_000_000));
        } catch (Exception e) {
            payload.put("ok", false);
            payload.put("database", Map.of(
                    "ok", false,
                    "error", String.valueOf(e.getMessage()),
                    "latencyMs", (System.nanoTime() - started) / 1_000_000));
        }
        return payload;
    }

    @GetMapping("/trial-balance")
    public TrialBalance trialBalance(
            @RequestParam UUID companyId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.trialBalance(companyId, period(from, to));
    }

    @GetMapping("/sales-summary")
    public SalesSummary salesSummary(
            @RequestParam UUID companyId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.salesSummary(companyId, period(from, to));
    }

    @GetMapping("/stock-valuation")
    public StockValuation stockValuation(@RequestParam UUID companyId) {
        return service.stockValuation(companyId);
    }

    private ReportPeriod period(LocalDate from, LocalDate to) {
        return ReportPeriod.of(from, to, properties.maxPeriodDays());
    }
}
