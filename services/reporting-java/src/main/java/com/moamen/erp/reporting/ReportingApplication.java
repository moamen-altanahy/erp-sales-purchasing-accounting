package com.moamen.erp.reporting;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * Read-only reporting service for the ERP.
 *
 * The ERP's writes stay in the NestJS API; this module answers the reporting questions
 * (trial balance, sales summary, stock valuation) against the same PostgreSQL database,
 * with its own queries, its own tests and its own deployment.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class ReportingApplication {
    public static void main(String[] args) {
        SpringApplication.run(ReportingApplication.class, args);
    }
}
