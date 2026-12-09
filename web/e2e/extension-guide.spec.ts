// Innstillinger → Chrome-utvidelse: the guide to installing and updating the extension from
// the zip the server offers (GET /api/extension, faked here), and the notice about a new
// version. The extension is faked the way bridge.js marks the page:
// <html data-whoareyou-extension="<version>">.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, desktop: 1440 } as const;
const NEW_VERSION = 'Det finnes en ny versjon av WhoareYou-utvidelsen';

/** The server offers this version of the zip. */
async function offer(page: Page, version: string | null = '1.2.0') {
  await page.route(
    (url) => url.pathname === '/api/extension',
    (route) =>
      version
        ? route.fulfill({ json: { version } })
        : route.fulfill({ status: 404, json: { error: 'Not here', code: 'not_found' } })
  );
}

/** The extension, installed in this browser, as bridge.js marks the page. */
async function installed(page: Page, version: string) {
  await page.addInitScript((version) => {
    const mark = () => {
      document.documentElement.dataset.whoareyouExtension = version;
    };
    if (document.documentElement) mark();
    else document.addEventListener('DOMContentLoaded', mark);
  }, version);
}

const steps = (page: Page, title: string) =>
  page
    .locator('section.card', { has: page.getByRole('heading', { name: title }) })
    .locator('ol > li');

test.describe('Chrome-utvidelse', () => {
  test('without the extension: how to install it, and the zip to download', async ({ page }) => {
    await offer(page);
    await page.setViewportSize({ width: WIDTHS.desktop, height: 900 });
    await page.goto('/settings');
    await page.getByRole('link', { name: /Chrome-utvidelse/ }).click();
    await expect(page).toHaveURL(/\/settings\/extension$/);

    await expect(page.getByText(/Med utvidelsen legger du til et produkt/)).toBeVisible();
    await expect(page.getByText(NEW_VERSION)).toHaveCount(0);
    await expect(steps(page, 'Installere')).toHaveCount(6);
    await expect(page.getByText(/Dokumenter\\WhoareYou-utvidelse/).first()).toBeVisible();
    await expect(
      page.getByText('«Utviklermodus» (Developer mode)', { exact: false })
    ).toBeVisible();
    await expect(page.getByText(/«Last inn upakket» \(Load unpacked\)/)).toBeVisible();
    const download = page.getByRole('link', { name: 'Last ned utvidelsen' });
    await expect(download).toHaveAttribute('href', '/api/extension/whoareyou-utvidelse.zip');
    await expect(page.getByText('Zip-fil, versjon 1.2.0').first()).toBeVisible();
    await expect(steps(page, 'Oppdatere')).toHaveCount(4);
    await expect(page).toHaveScreenshot('extension-guide-desktop.png', { fullPage: true });

    await page.setViewportSize({ width: WIDTHS.phone, height: 844 });
    await expect(page).toHaveScreenshot('extension-guide-phone.png', { fullPage: true });
  });

  test('the address to paste into Chrome is copied with one press', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await offer(page);
    await page.goto('/settings/extension');
    await page.getByRole('button', { name: 'Kopier adressen' }).click();
    await expect(page.getByText('Adressen er kopiert.', { exact: false })).toBeVisible();
  });

  test('an older extension: the notice once elsewhere, and the update steps on the guide', async ({
    page
  }) => {
    await offer(page);
    await installed(page, '1.1.0');
    await page.setViewportSize({ width: WIDTHS.desktop, height: 900 });
    await page.goto('/');
    const toast = page.getByRole('status').filter({ hasText: NEW_VERSION });
    await expect(toast).toBeVisible();
    await toast.getByRole('button', { name: 'Se hvordan' }).click();
    await expect(page).toHaveURL(/\/settings\/extension#oppdatere$/);

    // On the page itself (the toast may still be fading out).
    await expect(page.getByRole('main').getByText(NEW_VERSION)).toBeVisible();
    await expect(
      page.getByText('Du har versjon 1.1.0, den nye er 1.2.0.', { exact: false })
    ).toBeVisible();
    // In the notice, and as the first update step
    const downloads = page.getByRole('link', { name: 'Last ned den nye versjonen' });
    await expect(downloads).toHaveCount(2);
    await expect(downloads.first()).toHaveAttribute(
      'href',
      '/api/extension/whoareyou-utvidelse.zip'
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page).toHaveScreenshot('extension-guide-update-desktop.png');
    await page.setViewportSize({ width: WIDTHS.phone, height: 844 });
    await expect(page).toHaveScreenshot('extension-guide-update-phone.png');

    // Said once per version: not again on the next visit
    const asked = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/extension');
    await page.goto('/');
    await asked;
    await page.waitForTimeout(500);
    await expect(page.getByText(NEW_VERSION)).toHaveCount(0);
  });

  test('the notice goes away by itself once the new version is loaded', async ({ page }) => {
    await offer(page);
    await installed(page, '1.1.0');
    await page.goto('/settings/extension');
    await expect(page.getByText(NEW_VERSION)).toBeVisible();
    // ↻ in chrome://extensions: background.js marks open tabs again with the new version
    await page.evaluate(() => {
      document.documentElement.dataset.whoareyouExtension = '1.2.0';
    });
    await expect(page.getByText(NEW_VERSION)).toHaveCount(0);
    await expect(
      page.getByText('Utvidelsen er installert og oppdatert (versjon 1.2.0).')
    ).toBeVisible();
  });

  test('an extension as new as the one offered, or newer, hears nothing', async ({ page }) => {
    await offer(page);
    await installed(page, '1.3.0');
    const asked = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/extension');
    await page.goto('/');
    await asked;
    await page.waitForTimeout(500);
    await expect(page.getByText(NEW_VERSION)).toHaveCount(0);
    await page.goto('/settings/extension');
    await expect(
      page.getByText('Utvidelsen er installert og oppdatert (versjon 1.3.0).')
    ).toBeVisible();
  });

  test('when the zip is not there, it says so in words', async ({ page }) => {
    await offer(page, null);
    await page.goto('/settings/extension');
    await expect(
      page.getByText('Utvidelsen kan ikke lastes ned akkurat nå.', { exact: false }).first()
    ).toBeVisible();
    await expect(page.getByText('Not here')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Last ned utvidelsen' })).toHaveCount(0);
  });

  test('«Legg til fra nettbutikk» without a product links to the guide', async ({ page }) => {
    await offer(page);
    await page.goto('/gifts/add');
    await page.getByRole('link', { name: 'Slik installerer du utvidelsen' }).click();
    await expect(page).toHaveURL(/\/settings\/extension$/);
  });
});
