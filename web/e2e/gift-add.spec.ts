// «Legg til fra nettbutikk» (/gifts/add#p=…): what the Chrome extension (extension/) sends
// from a shop's page. The gift API is faked (gifts.ts); the shop's pictures are drawn here.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts, type Sent } from './gifts.ts';

let sent: Sent;

/** What the extension does (extension/background.js): JSON → UTF-8 → base64url. */
const hashOf = (data: unknown) => '#p=' + Buffer.from(JSON.stringify(data)).toString('base64url');

const PRODUCT = {
  v: 1,
  kind: 'product',
  url: 'https://www.elkjop.no/product/gaming/tastatur/logitech-g316/1109235',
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

async function fakeShop(page: Page, same: object[] = []) {
  await page.route('https://media.shop.example/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: picture(route.request().url().includes('side') ? '#0ea5e9' : '#6366f1')
    })
  );
  // Registered after fakeGifts, so it answers first: the «finnes allerede» lookup.
  await page.route(
    (url) => url.pathname === '/api/gifts/products' && url.searchParams.has('url'),
    (route) => route.fulfill({ json: { products: same } })
  );
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  sent = [];
  await fakeGifts(page, sent);
});

const FIRST = { timeout: 20_000 };

test('the product from the extension: pick a picture, check it, and add it as an idea or gift', async ({
  page
}) => {
  await fakeShop(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/add' + hashOf(PRODUCT));
  await expect(
    page.getByRole('heading', { level: 1, name: 'Legg til fra nettbutikk' })
  ).toBeVisible(FIRST);
  // Read once, then gone from the address: a reload does not offer it again.
  await expect(page).toHaveURL(/\/gifts\/add$/);
  const form = page.getByRole('form', { name: 'Legg til fra nettbutikk' });
  await expect(form.getByLabel('Navn', { exact: true })).toHaveValue(
    'Logitech G G316 X 98 gamingtastatur (hvit)'
  );
  await expect(form.getByRole('textbox', { name: /^Pris/ })).toHaveValue('1290');
  await expect(form.getByText('Fra elkjop.no.')).toBeVisible();

  await form.getByRole('button', { name: 'Bilde 2' }).click();
  await expect(form.getByRole('button', { name: 'Bilde 2' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page.screenshot({ path: test.info().outputPath('gift-add-desktop.png'), fullPage: true });

  await form.getByRole('button', { name: 'Legg til som idé eller gave' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const created = sent.filter((s) => s.method === 'POST' && s.path === '/api/gifts/products');
  expect(created.map((s) => s.body)).toEqual([
    {
      name: 'Logitech G G316 X 98 gamingtastatur (hvit)',
      url: PRODUCT.url,
      image_url: 'https://media.shop.example/g316-side.jpg',
      default_price: 1290
    }
  ]);
  await page.screenshot({ path: test.info().outputPath('gift-add-sheet.png') });
});

test('a product with the same link is offered instead of making a second one', async ({ page }) => {
  await fakeShop(page, [
    {
      uuid: 'pr-g316',
      name: 'Logitech G316 (hvit)',
      description: null,
      url: PRODUCT.url,
      image_url: null,
      default_price: '1290.00',
      currency_code: 'NOK',
      created_at: '2026-11-20T10:00:00.000Z',
      gift_count: 1
    }
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/add' + hashOf(PRODUCT));
  await expect(page.getByText('Finnes allerede:')).toBeVisible(FIRST);
  await expect(page.getByRole('button', { name: 'Logitech G316 (hvit)' })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('gift-add-phone-same.png'),
    fullPage: true
  });

  await page.getByRole('button', { name: 'Bruk det som idé eller gave' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(sent.filter((s) => s.method === 'POST' && s.path === '/api/gifts/products')).toEqual([]);
});

test('without a product it says how to use the extension', async ({ page }) => {
  await fakeShop(page);
  await page.goto('/gifts/add');
  await expect(page.getByText('Ingen produkt å legge til')).toBeVisible(FIRST);
});

test('without pictures or a price it still works, and an empty name is not saved', async ({
  page
}) => {
  await fakeShop(page);
  await page.goto('/gifts/add' + hashOf({ ...PRODUCT, images: [], image_url: null, price: null }));
  const form = page.getByRole('form', { name: 'Legg til fra nettbutikk' });
  await expect(form.getByRole('textbox', { name: /^Pris/ })).toHaveValue('', FIRST);
  await form.getByLabel('Navn', { exact: true }).fill('  ');
  await expect(form.getByText('Skriv et navn')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Legg til som idé eller gave' })).toBeDisabled();
  await expect(form.getByRole('button', { name: 'Bare lagre produktet' })).toBeDisabled();
});
