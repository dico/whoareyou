// Browser tests and screenshots of v2 (plan §4.6 and §5.3). They run in Docker on the dev
// server against the running Vite dev server (service web), with the API faked per test:
//   docker compose --profile test run --rm web-e2e
//   docker compose --profile test run --rm web-e2e npx playwright test --update-snapshots
// See docs/testing.md.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // Screenshots live next to the specs, named without the platform (the image is fixed).
  snapshotPathTemplate: '{testDir}/screenshots/{arg}{ext}',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  expect: {
    // A fresh browser context loads every module from the Vite dev server, which takes
    // seconds on a busy dev server; the first check on a page waits for that.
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
