package com.moamen.erp.reporting.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "reporting")
public record ReportingProperties(String apiKey, int maxPeriodDays) {
    public ReportingProperties {
        if (maxPeriodDays <= 0) {
            maxPeriodDays = 366;
        }
    }

    public boolean secured() {
        return apiKey != null && !apiKey.isBlank();
    }
}
