package com.moamen.erp.reporting.service;

import com.moamen.erp.reporting.domain.ReportPeriod;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ReportPeriodTest {

    @Test
    void acceptsAnOrdinaryMonth() {
        ReportPeriod period = ReportPeriod.of(LocalDate.of(2026, 3, 1), LocalDate.of(2026, 3, 31), 366);

        assertThat(period.from()).isEqualTo(LocalDate.of(2026, 3, 1));
        assertThat(period.to()).isEqualTo(LocalDate.of(2026, 3, 31));
    }

    @Test
    void refusesAReversedRange() {
        assertThatThrownBy(() -> ReportPeriod.of(LocalDate.of(2026, 3, 31), LocalDate.of(2026, 3, 1), 366))
                .isInstanceOf(ReportPeriod.InvalidPeriodException.class)
                .hasMessageContaining("is after");
    }

    @Test
    void refusesAPeriodLongerThanTheMaximum() {
        assertThatThrownBy(() -> ReportPeriod.of(LocalDate.of(2025, 1, 1), LocalDate.of(2026, 12, 31), 366))
                .isInstanceOf(ReportPeriod.InvalidPeriodException.class)
                .hasMessageContaining("maximum is 366");
    }

    @Test
    void refusesAMissingBound() {
        assertThatThrownBy(() -> ReportPeriod.of(null, LocalDate.of(2026, 1, 1), 366))
                .isInstanceOf(ReportPeriod.InvalidPeriodException.class)
                .hasMessageContaining("required");
    }
}
