package com.moamen.erp.reporting.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

public record SalesSummary(
        String companyId,
        LocalDate from,
        LocalDate to,
        long invoiceCount,
        BigDecimal subtotal,
        BigDecimal tax,
        BigDecimal total,
        BigDecimal paid,
        BigDecimal outstanding,
        Map<String, Long> countByStatus,
        Map<String, BigDecimal> totalByStatus) {
}
