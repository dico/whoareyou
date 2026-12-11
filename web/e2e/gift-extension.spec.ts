// A shop that stops the server's «Hent» (GET /api/gifts/products/scrape says blocked): the
// owner's Chrome extension reads the page instead (lib/api/extension.ts, extension/bridge.js).
// The extension is faked here the way bridge.js behaves: it marks <html> and answers
// window.postMessage. The gift API is faked (gifts.ts); the shop's pictures are drawn here.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts, type Sent } from './gifts.ts';

let sent: Sent;

const LINK = 'https://www.elkjop.no/product/gaming/tastatur/logitech-g316/1109235';

/** What extractProduct() reads from the shop's page (extension/extract.js). */
const PRODUCT = {
  v: 1,
  kind: 'product',
  url: LINK,
  name: 'Logitech G G316 X 98 gamingtastatur (hvit)',
  image_url: 'https://media.shop.example/g316.jpg',
  images: ['https://media.shop.example/g316.jpg', 'https://media.shop.example/g316-side.jpg'],
  price: 1290,
  currency: 'NOK',
  shop: 'elkjop.no',
  source: 'jsonld'
};

const picture = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${fill}"/><rect x="60" y="150" width="280" height="100" rx="12" fill="#fff"/></svg>`;

/** The shop stops the server, and its pictures are drawn. */
async function blockedShop(page: Page) {
  await page.route('https://media.shop.example/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: picture(route.request().url().includes('side') ? '#0ea5e9' : '#6366f1')
    })
  );
  await page.route(
    (url) => url.pathname === '/api/gifts/products/scrape',
    (route) =>
      route.fulfill({
        json: { url: LINK, title: '', image_url: '', price: null, blocked: true }
      })
  );
}

/**
 * The extension as bridge.js is: <html data-whoareyou-extension>, and an answer to
 * { source: 'whoareyou-app', type: 'fetch-product' } after a while. `product: null` answers
 * with an error (the page could not be read).
 */
async function fakeExtension(page: Page, product: object | null) {
  await page.addInitScript(
    ({ product }) => {
      const w = window as unknown as { __asked: string[] };
      w.__asked = [];
      const mark = () => {
        document.documentElement.dataset.whoareyouExtension = '1.1.0';
      };
      if (document.documentElement) mark();
      else document.addEventListener('DOMContentLoaded', mark);
      window.addEventListener('message', (event) => {
        const data = event.data as { source?: string; type?: string; id?: string; url?: string };
        if (event.source !== window || data?.source !== 'whoareyou-app') return;
        if (data.type !== 'fetch-product') return;
        w.__asked.push(data.url ?? '');
        setTimeout(() => {
          window.postMessage(
            product
              ? { source: 'whoareyou-ext', type: 'product', id: data.id, product }
              : { source: 'whoareyou-ext', type: 'product', id: data.id, error: 'Frame removed' },
            location.origin
          );
        }, 1200);
      });
    },
    { product }
  );
}

const asked = (page: Page) =>
  page.evaluate(() => (window as unknown as { __asked: string[] }).__asked);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  sent = [];
  await fakeGifts(page, sent);
});

const FIRST = { timeout: 20_000 };

const sentTo = (method: string, path: string) =>
  sent.filter((s) => s.method === method && s.path === path).map((s) => s.body);

test('«Legg til produkt»: a blocked shop is read by the extension, and the gift is made', async ({
  page
}) => {
  await blockedShop(page);
  await fakeExtension(page, PRODUCT);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).click(FIRST);
  const idea = page
    .getByRole('combobox', { name: 'Legg til produkt (søk eller lim inn lenke)' })
    .first();
  await idea.fill(LINK);
  await page.getByRole('option', { name: 'Hent produktet fra lenken' }).click();

  await expect(page.getByText('Henter med utvidelsen …')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('extension-quick-fetching.png') });

  await expect.poll(() => sentTo('POST', '/api/gifts/orders')).toHaveLength(1);
  expect(sentTo('POST', '/api/gifts/products')).toEqual([
    {
      name: 'Logitech G G316 X 98 gamingtastatur (hvit)',
      url: LINK,
      image_url: 'https://media.shop.example/g316.jpg',
      default_price: 1290
    }
  ]);
  expect(sentTo('POST', '/api/gifts/orders')).toEqual([
    expect.objectContaining({
      title: 'Logitech G G316 X 98 gamingtastatur (hvit)',
      product_uuid: 'pr-new',
      price: 1290,
      recipient_uuids: ['p-jonas']
    })
  ]);
  expect(await asked(page)).toEqual([LINK]);
  await expect(page.getByText('Henter med utvidelsen …')).toBeHidden();
  // The tip about the extension is for those without it.
  await expect(page.getByText(/Butikken stoppet hentingen/)).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('extension-quick-done.png') });
});

test('the product sheet: «Hent» fills in the name, price and a picture to choose', async ({
  page
}) => {
  await blockedShop(page);
  await fakeExtension(page, PRODUCT);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/products');
  await page.getByRole('button', { name: 'Nytt produkt' }).click(FIRST);
  const sheet = page.getByRole('dialog', { name: 'Nytt produkt' });
  await sheet.getByRole('textbox', { name: /^Lenke til butikken/ }).fill(LINK);
  await sheet.getByRole('button', { name: 'Hent' }).click();

  await expect(sheet.getByText('Henter med utvidelsen …')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('extension-sheet-fetching.png') });

  await expect(sheet.getByLabel('Produktnavn')).toHaveValue(
    'Logitech G G316 X 98 gamingtastatur (hvit)'
  );
  await expect(sheet.getByRole('textbox', { name: /^Pris/ })).toHaveValue('1290');
  await expect(sheet.getByText('Henter med utvidelsen …')).toBeHidden();
  await expect(sheet.getByRole('button', { name: 'Bilde 1' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await sheet.getByRole('button', { name: 'Bilde 2' }).click();
  await expect(sheet.getByRole('button', { name: 'Bilde 2' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page.screenshot({ path: test.info().outputPath('extension-sheet-filled.png') });
  // Read once, though the field was also left (its change reads the link by itself).
  expect(await asked(page)).toEqual([LINK]);

  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('POST', '/api/gifts/products')).toEqual([
    {
      name: 'Logitech G G316 X 98 gamingtastatur (hvit)',
      default_price: 1290,
      url: LINK,
      description: null,
      image_url: 'https://media.shop.example/g316-side.jpg'
    }
  ]);
});

test('when the extension cannot read it either, the form opens with the name from the link', async ({
  page
}) => {
  await blockedShop(page);
  await fakeExtension(page, null);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/events/e-jul26');
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).click(FIRST);
  const idea = page
    .getByRole('combobox', { name: 'Legg til produkt (søk eller lim inn lenke)' })
    .first();
  await idea.fill(LINK);
  await page.getByRole('option', { name: 'Hent produktet fra lenken' }).click();

  await expect(page.getByText(/heller ikke med utvidelsen/)).toBeVisible();
  const sheet = page.getByRole('dialog', { name: 'Nytt produkt' });
  await expect(sheet.getByLabel('Produktnavn')).not.toHaveValue('');
  await expect(sheet.getByRole('textbox', { name: /^Lenke til butikken/ })).toHaveValue(LINK);
  // No raw error text for the family
  await expect(page.getByText('Frame removed')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('extension-failed-phone.png') });
  expect(sentTo('POST', '/api/gifts/products')).toEqual([]);
});

test('without the extension, the tip about it is shown as before', async ({ page }) => {
  await blockedShop(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/products');
  await page.getByRole('button', { name: 'Nytt produkt' }).click(FIRST);
  const sheet = page.getByRole('dialog', { name: 'Nytt produkt' });
  await sheet.getByRole('textbox', { name: /^Lenke til butikken/ }).fill(LINK);
  await sheet.getByRole('button', { name: 'Hent' }).click();
  await expect(page.getByText(/hentes bilde og pris av seg selv/)).toBeVisible();
  await expect(sheet.getByText('Henter med utvidelsen …')).toBeHidden();
});
