package com.moamen.erp.reporting.domain;

import java.math.BigDecimal;
import java.util.List;

public record StockValuation(
        String companyId,
        List<StockValuationLine> lines,
        BigDecimal totalValue,
        int productCount) {
}
