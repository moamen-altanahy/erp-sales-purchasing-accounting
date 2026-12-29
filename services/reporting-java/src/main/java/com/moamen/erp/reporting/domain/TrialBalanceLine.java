package com.moamen.erp.reporting.domain;

import java.math.BigDecimal;

public record TrialBalanceLine(
        String accountId,
        String code,
        String name,
        String type,
        BigDecimal debit,
        BigDecimal credit,
        BigDecimal balance) {
}
