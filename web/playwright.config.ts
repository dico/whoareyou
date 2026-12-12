// Browser tests and screenshots of v2 (docs/conventions.md, Done means). They run in Docker on the dev
// server against the running Vite dev server (service web), with the API faked per test:
//   docker compose --profile test run --rm web-e2e
//   docker compose --profile test run --rm web-e2e npx playwright test --update-snapshots
// See docs/testing.md.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  // Screenshots live next to the specs, named without the platform (the image is fixed).
  snapshotPathTemplate: '{testDir}/screenshots/{arg}{ext}',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  expect: {
    // The dev server is shared (other test runs, the dev containers): heavy pages such as the
    // style guide can take more than the default 5 s to show when it is busy.
    timeout: 10_000,
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.002 }
  },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    locale: 'nb-NO',
    timezoneId: 'Europe/Oslo',
    trace: 'retain-on-failure'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
