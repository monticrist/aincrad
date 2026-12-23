import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
    // the server tests on a real PostgreSQL (see the file); without it they run on the embedded one
    setupFiles: process.env.TEST_DATABASE_URL ? ['apps/server/test/helpers/real-postgres.ts'] : [],
  },
});
