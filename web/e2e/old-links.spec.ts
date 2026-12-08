// After the switch (plan phase 7): v1's old addresses open the same page in the app, the app
// is at the root with no way back to v1, and a path without a page says so.
import { test, expect } from './fixtures.ts';

test('v1’s addresses open the same page, with their query', async ({ page }) => {
  await page.goto('/timeline?post=p1');
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '?post=p1');
  await page.goto('/contacts/c2/posts');
  await expect(page).toHaveURL(/\/contacts\/c2\?tab=timeline$/);
  await page.goto('/admin/consistency');
  await expect(page).toHaveURL(/\/settings\/cleanup\?tab=relations$/);
  await page.goto('/admin/labels');
  await expect(page).toHaveURL(/\/settings\/labels$/);
});

test('a path without a page says so and leads home, and nothing links to v1', async ({ page }) => {
  await page.goto('/finnes-ikke');
  await expect(page.getByRole('heading', { level: 1, name: 'Fant ikke siden' })).toBeVisible();
  await expect(page.getByText(/gamle versjonen/)).toHaveCount(0);
  await page.getByRole('link', { name: 'Til Hjem' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
});

test('the app is installable: manifest, icons and the service worker are at the root', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    /^(\.\/|\/)?manifest\.json$/
  );
  for (const path of [
    '/manifest.json',
    '/sw.js',
    '/img/icon-192.png',
    '/img/icon-maskable-192.png'
  ]) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(200);
  }
});

test('a link from before the switch, under /v2, keeps its token after #', async ({ page }) => {
  await page.goto('/v2/settings/labels');
  await expect(page).toHaveURL(/\/settings\/labels$/);
  await page.goto('/v2/reset-password#abc123');
  await expect(page).toHaveURL(/\/reset-password#abc123$/);
});
