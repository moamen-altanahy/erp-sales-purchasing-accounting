# Applying the production standard to a project

Read `STANDARD.md` first. This file is the order of work, so two agents applying it to two different
projects end up with the same shape.

## 1. Look before you touch

```bash
git clone https://github.com/moamen-altanahy/<project>.git && cd <project>
ls; cat README.md; find . -name '*test*' -not -path './node_modules/*'
```

Write down what already exists. Most projects already have a README and a couple of test files; do
not replace what works.

## 2. Copy the kit

Node/Nest API:

```bash
mkdir -p src/common/middleware src/modules/core scripts docs .github/workflows
cp <standard>/api/nest/logger.ts src/common/logger.ts
cp <standard>/api/nest/request-context.middleware.ts src/common/middleware/
cp <standard>/api/nest/{health,errors,status}.controller.ts src/modules/core/
cp <standard>/api/nest/error-event.entity.ts src/modules/core/
cp <standard>/api/nest/status.generated.ts src/modules/core/
cp <standard>/scripts/*.mjs scripts/
cp <standard>/github/ci-node.yml .github/workflows/ci.yml
cp <standard>/docs/*.md docs/
```

Flask:

```bash
mkdir -p scripts docs .github/workflows
cp <standard>/python/portfolio_kit.py .
cp <standard>/python/status_report.py .
cp <standard>/python/test_portfolio_kit.py tests/
cp <standard>/scripts/load-test.mjs scripts/
cp <standard>/github/ci-python.yml .github/workflows/ci.yml
cp <standard>/docs/*.md docs/
```

Then wire the imports: register the blueprints or add the controllers to the module, add the
middleware before the routes, and add `GET /status` to the app's routes. Nothing else in the kit
needs editing.

## 3. Make the numbers real

1. Add the coverage tool (jest config or `pytest-cov`) with the exclusions written in the config.
2. Add `docs/whats-new.json` with the list of what this upgrade adds, in the user's language.
3. Run the test command once locally and confirm the count.
4. Push. The workflow writes the status file, commits it with `[skip ci]`, and the deploy job picks
   up that commit.

## 4. Prove each axis before reporting it

Follow section 5 of `STANDARD.md`. Keep the run link, the health URL, the p95, the restore-drill
output and a screenshot of the live status page. Those are what the portfolio contract asks for.

## 5. What not to do

- Do not type a number into the page or the case study.
- Do not call a deployment "staging" if it is the production URL.
- Do not claim managed backups, a global rate limit or a background worker the host does not give.
- Do not put customer data, credentials or real personal data in the seed.
