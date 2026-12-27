package com.moamen.erp.reporting.service;

import com.moamen.erp.reporting.domain.ReportPeriod;
import com.moamen.erp.reporting.domain.TrialBalance;
import com.moamen.erp.reporting.domain.TrialBalanceLine;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

/**
 * Turns the per-account sums into a trial balance and says whether it balances.
 *
 * The arithmetic is kept out of the query so it can be tested without a database: the
 * balance of an account is debit minus credit, and the report is balanced when the two
 * columns agree to the cent. A tolerance of half a cent absorbs the rounding of the
 * numeric(14,2) columns without hiding a real difference.
 */
@Component
public class TrialBalanceCalculator {

    static final BigDecimal TOLERANCE = new BigDecimal("0.005");

    public TrialBalance build(String companyId, ReportPeriod period, List<TrialBalanceLine> lines) {
        BigDecimal totalDebit = BigDecimal.ZERO;
        BigDecimal totalCredit = BigDecimal.ZERO;
        int withMovement = 0;
        for (TrialBalanceLine line : lines) {
            totalDebit = totalDebit.add(line.debit());
            totalCredit = totalCredit.add(line.credit());
            if (line.debit().signum() != 0 || line.credit().signum() != 0) {
                withMovement++;
            }
        }
        totalDebit = money(totalDebit);
        totalCredit = money(totalCredit);
        BigDecimal difference = money(totalDebit.subtract(totalCredit));
        boolean balanced = difference.abs().compareTo(TOLERANCE) < 0;
        return new TrialBalance(companyId, period.from(), period.to(), lines,
                totalDebit, totalCredit, difference, balanced, withMovement);
    }

    public static BigDecimal money(BigDecimal value) {
        return (value == null ? BigDecimal.ZERO : value).setScale(2, RoundingMode.HALF_UP);
    }
}
