# Reporting service (Java / Spring Boot)

A read-only reporting service for the ERP, written in Java 17 with Spring Boot 3.3. It answers
three reporting questions straight from the ERP's PostgreSQL database: the trial balance, a sales
summary for a period, and the stock valuation. It never writes.

The ERP's writes stay in the NestJS API (`apps/api`). This module exists because reporting is a
bounded area with its own access pattern (long reads, no transactions, no cache), and because a
company running the ERP may want its reports on a service of its own.

## Endpoints

| Method | Path | What it answers |
| --- | --- | --- |
| GET | `/api/reports/health` | Is the service up, and does the database answer? (`companies` count, latency) |
| GET | `/api/reports/trial-balance?companyId=&from=&to=` | Debit and credit per account over posted journals, the two totals, and whether the book balances |
| GET | `/api/reports/sales-summary?companyId=&from=&to=` | Invoice count, subtotal, VAT, total, paid, outstanding, and the split by invoice status |
| GET | `/api/reports/stock-valuation?companyId=` | Quantity × cost per active product, and the total stock value |

Dates are `yyyy-mm-dd`. A period longer than `reporting.max-period-days` (default 366) or a
reversed range is a 400, not a slow query. With `REPORTING_API_KEY` set, every report call needs
`X-Report-Key`; the health endpoint stays open for monitoring.

Example against the seeded demo database:

```bash
COMPANY=$(curl -s localhost:3000/api/companies ... | jq -r '.[0].id')
curl "localhost:8081/api/reports/trial-balance?companyId=$COMPANY&from=2026-01-01&to=2026-12-31"
```

## Why the money is never a double

Every sum is cast to `numeric(14,2)` in the database and read as `BigDecimal`; the arithmetic
(differences, totals, the balance check) happens in `TrialBalanceCalculator` on `BigDecimal`, with
a half-cent tolerance for the two columns to agree. No value passes through a floating-point type.

## Tests

```bash
./mvnw verify                 # unit + controller tests (no database needed)
ERP_TEST_DB=1 ./mvnw verify   # also runs the integration tests against a live ERP database
```

- `TrialBalanceCalculatorTest` and `ReportPeriodTest`: the arithmetic and the period rules, no database.
- `ReportControllerTest`: the HTTP contract with a mocked service — JSON shape, the key filter, 400s.
- `ReportingIntegrationTest`: runs against the ERP's own schema and seed data, and compares every
  number with a separate SQL aggregate, so the Java mapping is checked against the database rather
  than a fixture. CI starts the ERP API, lets it create and seed the schema, then runs this.

## Run it

```bash
# with the rest of the stack
docker compose up --build reporting

# on its own, against a database you already have
ERP_DB_URL=jdbc:postgresql://127.0.0.1:5432/erp_db DB_USER=erp DB_PASS=erp_pass ./mvnw spring-boot:run
```

The service listens on `:8081` by default (`REPORTING_PORT` changes it).
