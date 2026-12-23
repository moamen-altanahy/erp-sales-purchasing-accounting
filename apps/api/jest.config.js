/**
 * Unit tests always run; the integration suite needs a real Postgres and runs when RUN_INTEGRATION=1.
 *
 * The integration suite shares ONE database, so two workers running at once race each other: one
 * file truncates and seeds while another reads, and the schema sync collides with itself
 * (a duplicate key on pg_type_typname_nsp_index for CREATE TABLE "roles"). Serialising the run is
 * the isolation: no second connection can change the data under a test that is reading it.
 */
const integration = String(process.env.RUN_INTEGRATION || '').toLowerCase() === '1';

module.exports = {
    preset: 'ts-jest',
    ...(integration ? { maxWorkers: 1 } : {}),
    testEnvironment: 'node',
    rootDir: '.',
    roots: ['<rootDir>/test'],
    testMatch: ['**/*.spec.ts'],
    testTimeout: 60000,
    collectCoverageFrom: [
        'src/**/*.ts',
        '!src/main.ts',
        '!src/seed/**',
        '!src/**/*.module.ts',
        '!src/**/*.entity.ts',
        '!src/**/dto/**',
    ],
    coverageDirectory: 'coverage',
    coverageReporters: ['text-summary', 'text', 'lcov', 'json-summary'],
    coverageThreshold: {
        global: { statements: 40, branches: 30, functions: 35, lines: 40 },
    },
};
