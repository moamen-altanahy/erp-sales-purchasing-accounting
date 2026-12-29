package com.moamen.erp.reporting.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record TrialBalance(
        String companyId,
        LocalDate from,
        LocalDate to,
        List<TrialBalanceLine> lines,
        BigDecimal totalDebit,
        BigDecimal totalCredit,
        BigDecimal difference,
        boolean balanced,
        int accountsWithMovement) {
}
