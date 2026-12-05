// Minner (draft 04) with the fake API on Saturday 5 December 2026: the day's memory, the
// rest by year, «Nære | Alle», «Ikke vis igjen», a memory opened in a sheet, and the week.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

/** Loads every photo now (they are lazy), so the screenshot has them all. */
async function loadPhotos(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) => {
        img.loading = 'eager';
        return img.decode().catch(() => undefined);
      })
    )
  );
}

for (const [device, width] of [
  ['phone', 390],
  ['desktop', 1440]
] as const) {
  test(`Minner at ${device} width`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/v2/memories');
    await expect(page.getByRole('heading', { name: 'Første skitur med Ella' })).toBeVisible();
    await loadPhotos(page);
    await expect(page).toHaveScreenshot(`memories-${device}-light.png`, { fullPage: true });
  });
}

test('the day’s memory, the years, and what «Nære» leaves out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/memories');
  const highlight = page.getByRole('article', { name: 'Første skitur med Ella' });
  await expect(highlight).toContainText('Dagens minne');
  await expect(highlight).toContainText('For 4 år siden · 2022');
  await expect(highlight).toContainText('Ella og Leif · Oppdal');
  await expect(page.getByText('6 minner fra 5. desember · 1 om andre er skjult')).toBeVisible();

  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Første skitur med Ella',
    '2025',
    '2023',
    '2021',
    '2020 og eldre'
  ]);
  await expect(page.getByRole('region', { name: '2025' })).toContainText('For 1 år siden · 2');

  const note = page.getByText('1 minne om andre er skjult: Marte Haugen');
  await expect(note).toBeVisible();
  await page.getByRole('button', { name: 'Vis', exact: true }).click();
  await expect(page.getByRole('region', { name: '2024' })).toContainText(
    'Foreldremøte i 3B hjemme hos Marte.'
  );
  await expect(note).toBeHidden();
});

test('«Ikke vis igjen» hides the memory for good, with undo', async ({ page }) => {
  await page.goto('/v2/memories');
  const hidden = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/posts/m-ski/hide-memory')
  );
  await page.getByRole('button', { name: 'Ikke vis igjen' }).click();
  await hidden;
  await expect(page.getByText('Minnet vises ikke igjen')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Første skitur med Ella' })).toBeHidden();

  const shown = page.waitForRequest(
    (r) => r.method() === 'DELETE' && r.url().endsWith('/api/posts/m-ski/hide-memory')
  );
  await page.getByRole('button', { name: 'Angre' }).click();
  await shown;
  await expect(page.getByRole('heading', { name: 'Første skitur med Ella' })).toBeVisible();
});

test('a memory opens in a sheet; the week asks for seven days', async ({ page }) => {
  await page.goto('/v2/memories');
  await page.getByRole('link', { name: 'Juleverksted i barnehagen' }).click();
  const sheet = page.getByRole('dialog', { name: 'For 3 år siden · 2023' });
  await expect(sheet.locator('[data-post="m-workshop"]')).toContainText('Kari med Ella');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  const week = page.waitForRequest((r) => r.url().includes('/api/posts/memories/day?'));
  await page.getByRole('button', { name: 'Denne uken' }).click();
  expect(new URL((await week).url()).searchParams.get('days')).toBe('7');
});
