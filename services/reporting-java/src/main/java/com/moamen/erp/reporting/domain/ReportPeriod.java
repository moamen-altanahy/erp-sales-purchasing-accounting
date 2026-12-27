package com.moamen.erp.reporting.domain;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * The date range a report covers. A report that silently accepts a reversed or unbounded
 * period answers a question nobody asked, so the range is checked before a query runs.
 */
public record ReportPeriod(LocalDate from, LocalDate to) {

    public static ReportPeriod of(LocalDate from, LocalDate to, int maxDays) {
        if (from == null || to == null) {
            throw new InvalidPeriodException("from and to are required (yyyy-mm-dd)");
        }
        if (from.isAfter(to)) {
            throw new InvalidPeriodException("from (" + from + ") is after to (" + to + ")");
        }
        long days = ChronoUnit.DAYS.between(from, to) + 1;
        if (days > maxDays) {
            throw new InvalidPeriodException("period is " + days + " days; the maximum is " + maxDays);
        }
        return new ReportPeriod(from, to);
    }

    public static class InvalidPeriodException extends RuntimeException {
        public InvalidPeriodException(String message) {
            super(message);
        }
    }
}
