// Turns the real test, coverage and load output into the file the Status page reads.
// Nothing here is typed by hand: every number comes from a runner or is left at zero.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : fallback;
};
const readJson = (path) => (path && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);

const coverage = readJson(arg('coverage', 'coverage/coverage-summary.json'));
const jest = readJson(arg('jest', 'test-results.json'));
const load = readJson(arg('load', 'load-results.json'));
const drill = readJson(arg('drill', 'drill.json'));
const e2eLog = arg('e2e-log', null);
const out = arg('out', 'src/status/status.generated.ts');
// The same object as JSON, so a deployed build can read the newest numbers over HTTP instead of
// carrying them inside itself. That is what lets the page show the current run without a build.
const jsonOut = arg('json-out', null);
const whatsNewPath = arg('whats-new', 'docs/whats-new.json');

let e2ePassed = 0;
let e2eFailed = 0;
if (e2eLog && existsSync(e2eLog)) {
    const m = readFileSync(e2eLog, 'utf8').match(/RESULT:\s*(\d+)\s*passed,\s*(\d+)\s*failed/);
    if (m) {
        e2ePassed = Number(m[1]);
        e2eFailed = Number(m[2]);
    }
}

const assertions = (jest?.testResults || []).flatMap((f) => f.assertionResults || []);
const securityTests = assertions.filter((a) => /^security:/i.test(a.title || ''));
const securityProven = securityTests.length > 0 && securityTests.every((a) => a.status === 'passed');

// Unit and integration are counted from the file each test came from, never guessed: the suite runs
// test/integration/* against a real database and everything else is a unit test.
const isIntegration = (file) => /[\\/]test[\\/]integration[\\/]/.test(file?.name || '');
const passedIn = (files) => files.flatMap((f) => f.assertionResults || []).filter((a) => a.status === 'passed').length;
const jestFiles = jest?.testResults || [];
const integration = passedIn(jestFiles.filter(isIntegration));
const unit = passedIn(jestFiles.filter((f) => !isIntegration(f)));
const unitFailed = jest?.numFailedTests ?? 0;
const total = unit + integration + e2ePassed;
const whatsNew = readJson(whatsNewPath)?.items ?? [];
// one definition of the run URL: the status file and the evidence links must agree on it
const runUrl = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : null;

const status = {
    generated: true,
    generatedAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA || 'local',
    branch: process.env.GITHUB_REF_NAME || 'local',
    runId: process.env.GITHUB_RUN_ID || null,
    runUrl: process.env.GITHUB_RUN_ID
        ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
        : null,
    tests: {
        unit,
        integration,
        e2e: e2ePassed,
        total,
        passed: unit + integration + e2ePassed,
        failed: unitFailed + e2eFailed,
    },
    coverage: {
        statements: coverage?.total?.statements?.pct ?? 0,
        branches: coverage?.total?.branches?.pct ?? 0,
        functions: coverage?.total?.functions?.pct ?? 0,
        lines: coverage?.total?.lines?.pct ?? 0,
    },
    load: {
        p95Ms: load?.p95Ms ?? null,
        requests: load?.requests ?? 0,
        // The load test records its own concurrency; dropping it here made the status page claim
        // "concurrency 0" for a run that used 15.
        concurrency: load?.concurrency ?? 0,
        errors: load?.errors ?? 0,
    },
    drill: drill
        ? (() => {
              const compared = Object.keys(drill.tables || {}).length;
              const matched = Object.values(drill.tables || {}).filter((t) => t.match).length;
              return {
                  // A drill that compared no tables proves nothing, whatever its own ok flag says.
                  ok: !!drill.ok && compared > 0 && matched === compared,
                  dumpBytes: drill.dumpBytes ?? 0,
                  tablesCompared: compared,
                  tablesMatched: matched,
              };
          })()
        : null,
    staging: {
        url: process.env.STAGING_URL || null,
        healthUrl: process.env.STAGING_URL ? `${process.env.STAGING_URL.replace(/\/$/, '')}/api/health` : null,
        checkedAt: process.env.STAGING_URL ? new Date().toISOString() : null,
    },
    security: {
        proven: securityProven,
        tests: securityTests.length,
        titles: securityTests.map((a) => a.title),
    },
    evidence: {
        tests: runUrl,
        coverage: runUrl,
        ci: runUrl,
        security: process.env.EVIDENCE_SECURITY || null,
        performance: runUrl,
        monitoring: process.env.EVIDENCE_MONITORING || null,
        docs: process.env.EVIDENCE_DOCS || null,
        seed: process.env.EVIDENCE_SEED || null,
    },
    whatsNew,
};

const ts = `/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = ${JSON.stringify(status, null, 4)};
`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, ts);
if (jsonOut) {
    mkdirSync(dirname(jsonOut), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(status, null, 2) + '\n');
}
console.log(`status written to ${out}: ${total} tests, coverage lines ${status.coverage.lines}%`);
