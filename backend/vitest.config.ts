import { defineConfig } from 'vitest/config';

// Two kinds of tests:
// - unit: test/unit/**, no database. Runs in `npm run check` and in the Docker build.
// - api:  test/api/**, real routes (app.js) against a throwaway MySQL database.
//         Runs with `docker compose --profile test run --rm backend-test` (see docs/testing.md).
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.{js,ts}'],
          environment: 'node'
        }
      },
      {
        test: {
          name: 'api',
          include: ['test/api/**/*.test.{js,ts}'],
          environment: 'node',
          globalSetup: ['test/api/global-setup.ts'],
          // One database for all files: run them one at a time.
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 60_000
        }
      }
    ]
  }
});
