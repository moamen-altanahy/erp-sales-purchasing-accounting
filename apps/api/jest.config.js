/** Unit tests always run; the integration suite needs a real Postgres and runs when RUN_INTEGRATION=1. */
module.exports = {
    preset: 'ts-jest',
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
