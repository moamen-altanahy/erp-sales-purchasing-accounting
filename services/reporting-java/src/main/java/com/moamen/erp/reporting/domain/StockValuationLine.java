package com.moamen.erp.reporting.domain;

import java.math.BigDecimal;

public record StockValuationLine(
        String productId,
        String sku,
        String name,
        BigDecimal stockQty,
        BigDecimal unitCost,
        BigDecimal value) {
}
