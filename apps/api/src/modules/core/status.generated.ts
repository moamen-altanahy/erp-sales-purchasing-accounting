/**
 * Written by scripts/status-report.mjs in CI from the real jest/coverage output.
 * The committed copy says generated=false until a CI run has replaced it.
 */
export const STATUS = {
    generated: false,
    generatedAt: null as string | null,
    commit: 'dev',
    branch: 'main',
    runId: null as string | null,
    runUrl: null as string | null,
    tests: { unit: 0, integration: 0, e2e: 0, total: 0, passed: 0, failed: 0 },
    coverage: { statements: 0, branches: 0, functions: 0, lines: 0 },
    load: { p95Ms: null as number | null, requests: 0, errors: 0 },
    whatsNew: [] as string[],
};
