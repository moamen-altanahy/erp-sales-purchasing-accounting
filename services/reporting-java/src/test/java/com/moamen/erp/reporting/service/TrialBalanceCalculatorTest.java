package com.moamen.erp.reporting.service;

import com.moamen.erp.reporting.domain.ReportPeriod;
import com.moamen.erp.reporting.domain.TrialBalance;
import com.moamen.erp.reporting.domain.TrialBalanceLine;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class TrialBalanceCalculatorTest {

    private final TrialBalanceCalculator calculator = new TrialBalanceCalculator();
    private final ReportPeriod period = ReportPeriod.of(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31), 366);

    private static TrialBalanceLine line(String code, String debit, String credit) {
        BigDecimal d = new BigDecimal(debit);
        BigDecimal c = new BigDecimal(credit);
        return new TrialBalanceLine("id-" + code, code, "account " + code, "asset", d, c, d.subtract(c));
    }

    @Test
    void totalsBothColumnsAndReportsABalancedBook() {
        TrialBalance balance = calculator.build("company-1", period, List.of(
                line("1000", "1500.00", "0"),
                line("4000", "0", "1200.00"),
                line("2100", "0", "300.00")));

        assertThat(balance.totalDebit()).isEqualByComparingTo("1500.00");
        assertThat(balance.totalCredit()).isEqualByComparingTo("1500.00");
        assertThat(balance.difference()).isEqualByComparingTo("0.00");
        assertThat(balance.balanced()).isTrue();
        assertThat(balance.accountsWithMovement()).isEqualTo(3);
    }

    @Test
    void anUnbalancedBookIsReportedWithItsDifference() {
        TrialBalance balance = calculator.build("company-1", period, List.of(
                line("1000", "1500.00", "0"),
                line("4000", "0", "1499.99")));

        assertThat(balance.balanced()).isFalse();
        assertThat(balance.difference()).isEqualByComparingTo("0.01");
    }

    @Test
    void accountsWithNoMovementDoNotCountAsMovement() {
        TrialBalance balance = calculator.build("company-1", period, List.of(
                line("1000", "10.00", "0"),
                line("4000", "0", "10.00"),
                line("9999", "0", "0")));

        assertThat(balance.accountsWithMovement()).isEqualTo(2);
        assertThat(balance.lines()).hasSize(3);
        assertThat(balance.balanced()).isTrue();
    }

    @Test
    void anEmptyPeriodIsBalancedAndEmpty() {
        TrialBalance balance = calculator.build("company-1", period, List.of());

        assertThat(balance.lines()).isEmpty();
        assertThat(balance.totalDebit()).isEqualByComparingTo("0.00");
        assertThat(balance.balanced()).isTrue();
    }
}
