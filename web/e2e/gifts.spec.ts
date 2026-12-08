// Gaver (draft 03) with the gift API faked: the Christmas plan at phone and desktop width,
// someone's history (what they got and from whom), adding a gift, «Velg» on a wish,
// «Bytt produkt» with a photo, occasions, wishlists and their share links, the page a link
// shows without a login, products and the person page's card.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts, JONAS_HISTORY, type Sent } from './gifts.ts';
import { PROFILES } from './profiles.ts';

let sent: Sent;

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  sent = [];
  await fakeGifts(page, sent);
});

// The first visit to a page compiles it in a fresh Vite, which can take a while.
const FIRST = { timeout: 20_000 };

const sentTo = (method: string, path: string) =>
  sent.filter((s) => s.method === method && s.path === path).map((s) => s.body);

test('the plan at desktop width, with Jonas’s history beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/gifts?person=p-jonas');
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible(FIRST);
  const history = page.getByRole('complementary', { name: 'Gavehistorikk' });
  await expect(history.getByRole('heading', { name: 'Jonas Berg' })).toBeVisible();
  await expect(history).toContainText('Nevø/Niese · 10 år · 31 gaver siden 2017');
  await expect(page).toHaveScreenshot('gifts-plan-desktop-light.png', { fullPage: true });
});

// A row's background reaches the card's edges and rounded corners, with no stripe under it.
for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });

    test('the picked person is the last row of «Mangler gave»', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto('/v2/gifts?person=p-per');
      const missing = page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: 'Mangler gave', exact: true }) })
        .last();
      await expect(missing.getByRole('link', { name: 'Per Nordby' })).toHaveAttribute(
        'aria-current',
        'true',
        FIRST
      );
      await expect(missing).toHaveScreenshot(`gifts-plan-picked-last-${theme}.png`);
      // Hovering the last row of the next group looks the same at the corners.
      const ideas = page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: 'Har idé', exact: true }) })
        .last();
      await ideas.getByRole('listitem').last().hover();
      await expect(ideas).toHaveScreenshot(`gifts-plan-hover-last-${theme}.png`);
    });
  });
}

// No scrolling inside scrolling: the history scrolls with the page, and stops where it can
// be seen (at the top when it fits, with its end in view when it is taller than the screen).
test('a history taller than the screen scrolls with the page to its end', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/v2/gifts?person=p-jonas');
  const history = page.getByRole('complementary', { name: 'Gavehistorikk' });
  await expect(history.getByRole('heading', { name: 'Jonas Berg' })).toBeVisible(FIRST);
  const scrollsInside = await history.evaluate((panel) =>
    [panel, ...panel.querySelectorAll('*')].some(
      (el) =>
        el.scrollHeight > el.clientHeight + 1 &&
        ['auto', 'scroll'].includes(getComputedStyle(el).overflowY)
    )
  );
  expect(scrollsInside).toBe(false);
  await expect(history).toHaveCSS('position', 'sticky');
  expect(await history.evaluate((el) => parseFloat(getComputedStyle(el).top))).toBeLessThan(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(history.getByText('Lue og votter')).toBeInViewport();
  const box = await history.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(600);
  await expect(page).toHaveScreenshot('gifts-plan-history-scrolled-light.png');
});

test('a history that fits stays at the top while the plan scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/v2/gifts?person=p-mats');
  const history = page.getByRole('complementary', { name: 'Gavehistorikk' });
  await expect(history.getByRole('heading', { name: 'Mats Berg' })).toBeVisible(FIRST);
  await expect(history).toHaveCSS('top', '24px');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(history.getByRole('heading', { name: 'Mats Berg' })).toBeInViewport();
});

test('the plan at phone width, and the history in a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/gifts');
  await expect(page.getByText('24. desember · om 19 dager')).toBeVisible(FIRST);
  await expect(page.getByRole('heading', { name: 'Mangler gave' })).toBeVisible();
  await expect(page).toHaveScreenshot('gifts-plan-phone-light.png', { fullPage: true });

  await page.getByRole('link', { name: 'Jonas Berg' }).click();
  await expect(page).toHaveURL(/person=p-jonas/);
  const sheet = page.getByRole('dialog', { name: 'Jonas Berg' });
  await expect(sheet.getByText('Lego Technic Monster Jam')).toBeVisible();
  await expect(page).toHaveScreenshot('gifts-history-phone-light.png');
  await sheet.getByRole('button', { name: 'Lukk' }).click();
  await expect(page).not.toHaveURL(/person=/);
});

// Each page light and dark: colours that only go wrong in the dark show up here. The plan's
// light pictures are taken by the tests above.
const PAGES = [
  ['events-phone', '/v2/gifts/events', 'Ella 8 år', 390],
  ['wishlists-desktop', '/v2/gifts/wishlists', 'Kaffekopper fra Figgjo', 1440],
  ['products-phone', '/v2/gifts/products', 'Kokebok: Norsk jul', 390]
] as const;
const DARK_ONLY = [
  ['plan-desktop', '/v2/gifts?person=p-jonas', 'Nevø/Niese', 1440],
  ['plan-phone', '/v2/gifts', 'Mangler gave', 390]
] as const;

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });

    for (const [name, path, text, width] of theme === 'dark' ? [...PAGES, ...DARK_ONLY] : PAGES) {
      test(`gift page: ${name}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await expect(page.getByText(text).first()).toBeVisible(FIRST);
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expect(page).toHaveScreenshot(`gifts-${name}-${theme}.png`, { fullPage: true });
      });
    }
  });
}

test.describe('dark', () => {
  test.use({ theme: 'dark' });

  test('the gift sheet at phone width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/v2/gifts');
    await page.getByRole('button', { name: 'Legg til gave til Mats Berg' }).click(FIRST);
    const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
    await expect(sheet.getByText('Ola Nordby')).toBeVisible();
    await expect(page).toHaveScreenshot('gifts-sheet-phone-dark.png');
  });
});

test('the gift sheet at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/gifts');
  await page.getByRole('button', { name: 'Legg til gave til Mats Berg' }).click();
  const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
  await expect(sheet.getByText('Ola Nordby')).toBeVisible();
  await expect(page).toHaveScreenshot('gifts-sheet-phone-light.png');
});

test('in November and December Gaver is in the phone’s bottom bar, and Minner under Mer', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/gifts');
  const bar = page.getByRole('navigation', { name: 'Hovedmeny' });
  await expect(bar.getByRole('link')).toHaveText(['Hjem', 'Personer', 'Gaver', 'Mer'], FIRST);
  await expect(bar.getByRole('link', { name: 'Gaver' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Mer' }).click();
  await page.getByRole('link', { name: 'Minner' }).click();
  await expect(page).toHaveURL(/\/v2\/memories$/);
  await expect(bar.getByRole('link', { name: 'Mer' })).toHaveAttribute('aria-current', 'page');
});

test('the rest of the year Minner is in the bottom bar, and Gaver under Mer', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00+02:00'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/gifts');
  const bar = page.getByRole('navigation', { name: 'Hovedmeny' });
  await expect(bar.getByRole('link')).toHaveText(['Hjem', 'Personer', 'Minner', 'Mer'], FIRST);
  await expect(bar.getByRole('link', { name: 'Mer' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Mer' }).click();
  await expect(page.getByRole('link', { name: 'Gaver' })).toBeVisible();
});

test('the plan: who needs a gift, has an idea or is ready, and what is spent', async ({ page }) => {
  await page.goto('/v2/gifts');
  await expect(page.getByText('2 av 7')).toBeVisible(FIRST);
  await expect(page.getByText('648 kr')).toBeVisible();
  await expect(page.getByText('I fjor: Kaffekvern fra dere')).toBeVisible();
  await expect(page.getByText('2024: Hodelykt fra dere')).toBeVisible();
  await expect(page.getByText('Lego Minecraft Grotten · fra ønskelisten')).toBeVisible();
  await expect(page.getByText('Kokebok: Norsk jul')).toBeVisible();
  // A wide screen shows the first person's history without asking.
  await expect(page.getByRole('complementary', { name: 'Gavehistorikk' })).toContainText(
    'Mats Berg'
  );
});

test('who got what, and from whom', async ({ page }) => {
  await page.goto('/v2/gifts?person=p-jonas');
  const history = page.getByRole('complementary', { name: 'Gavehistorikk' });
  await expect(history).toContainText('Dere har gitt Lego de 3 siste julene.', FIRST);
  const monsterJam = history.getByRole('button', { name: /Lego Technic Monster Jam/ });
  await expect(monsterJam).toContainText('fra dere');
  await expect(history.getByRole('button', { name: /Pysjamas med dinosaurer/ })).toContainText(
    'fra Aud og Leif'
  );
  await expect(history).toContainText('Ligner Store dinosaurleksikon (jul 2025)');
  await expect(history).toContainText('Valgt som idé');
});

test('«Velg» makes a wish this Christmas’s idea', async ({ page }) => {
  await page.goto('/v2/gifts?person=p-jonas');
  const history = page.getByRole('complementary', { name: 'Gavehistorikk' });
  const akebrett = history.getByRole('listitem').filter({ hasText: 'Akebrett' });
  await akebrett.getByRole('button', { name: 'Velg' }).click();
  await expect(page.getByText('«Akebrett» er lagt til som idé')).toBeVisible();
  expect(sentTo('POST', '/api/gifts/orders')).toEqual([
    {
      title: 'Akebrett',
      product_uuid: null,
      event_uuid: 'e-jul26',
      status: 'idea',
      visibility: 'shared',
      recipient_uuids: ['p-jonas'],
      wishlist_item_id: 2
    }
  ]);
});

test('«Legg til» gives a gift from the family to the person', async ({ page }) => {
  await page.goto('/v2/gifts');
  await page.getByRole('button', { name: 'Legg til gave til Mats Berg' }).click();
  const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
  await expect(sheet.getByText('Mats Berg')).toBeVisible();
  await expect(sheet.getByText('Kari Nordby')).toBeVisible();
  await expect(sheet.getByText('Ola Nordby')).toBeVisible();
  await sheet.getByRole('combobox', { name: 'Gave' }).fill('Kaffe');
  await page.getByRole('option', { name: 'Kaffekvern' }).click();
  await expect(sheet.getByLabel('Pris')).toHaveValue('1290');
  // Shared with the family by default, and the sheet says the recipient will not see it.
  await expect(sheet.getByRole('switch', { name: 'Delt med familien' })).toBeChecked();
  await expect(sheet).toContainText('Skjules for mottakeren til den er gitt.');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('POST', '/api/gifts/orders')).toEqual([
    {
      title: 'Kaffekvern',
      product_uuid: 'pr-kvern',
      order_type: 'outgoing',
      event_uuid: 'e-jul26',
      status: 'idea',
      price: 1290,
      notes: null,
      visibility: 'shared',
      recipient_uuids: ['p-mats'],
      giver_uuids: ['p-kari', 'p-ola'],
      recipient_company_uuids: [],
      giver_company_uuids: []
    }
  ]);
});

test('«Bytt produkt» gives one gift a new product with a photo', async ({ page }) => {
  await page.goto('/v2/gifts?person=p-jonas');
  const history = page.getByRole('complementary', { name: 'Gavehistorikk' });
  await history.getByRole('button', { name: /Lego Technic Monster Jam/ }).click();
  await page
    .getByRole('dialog', { name: 'Rediger gave' })
    .getByRole('button', { name: 'Bytt produkt' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Bytt produkt' });
  await sheet.getByRole('combobox', { name: 'Nytt produkt' }).fill('Lego Technic 42150');
  await page.getByRole('option', { name: 'Opprett «Lego Technic 42150»' }).click();
  await sheet.locator('input[type=file][capture]').setInputFiles({
    name: 'lego.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    )
  });
  // PhotoInput shows the photo; a second one takes its place.
  await expect(sheet.getByRole('img', { name: 'lego.png' })).toBeVisible();
  await sheet.locator('input[type=file][capture]').setInputFiles({
    name: 'lego-2.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    )
  });
  await expect(sheet.getByRole('img', { name: 'lego-2.png' })).toBeVisible();
  await expect(sheet.getByRole('img', { name: 'lego.png' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Bytt produkt' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('POST', '/api/gifts/products')).toEqual([{ name: 'Lego Technic 42150' }]);
  expect(sent.some((s) => s.path === '/api/gifts/products/pr-new/image')).toBe(true);
  expect(sentTo('PUT', '/api/gifts/orders/h1')).toEqual([
    { product_uuid: 'pr-new', title: 'Lego Technic 42150' }
  ]);
});

test('occasions: coming and past, and a new one starts as Christmas', async ({ page }) => {
  await page.goto('/v2/gifts/events');
  await expect(page.getByRole('heading', { name: 'Kommende hendelser' })).toBeVisible(FIRST);
  await expect(page.getByRole('link', { name: /Jul 2026/ })).toHaveAttribute(
    'href',
    '/v2/gifts/events/e-jul26'
  );
  await page.getByRole('button', { name: 'Ny hendelse' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Ny hendelse' });
  await expect(sheet.getByLabel('Navn på hendelse')).toHaveValue('Jul 2026');
  await expect(sheet.getByLabel('Dato')).toHaveValue('2026-12-24');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(page).toHaveURL(/\/v2\/gifts\/events\/new-uuid$/);
  expect(sentTo('POST', '/api/gifts/events')).toEqual([
    {
      name: 'Jul 2026',
      event_type: 'christmas',
      event_date: '2026-12-24',
      directions: 'both',
      budget: null,
      honoree_contact_uuids: []
    }
  ]);
});

test('an occasion opened from Hendelser stays under Hendelser', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/gifts/events');
  await page.getByRole('link', { name: /Ella 8 år/ }).click(FIRST);
  await expect(page).toHaveURL(/\/v2\/gifts\/events\/e-ella26$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ella 8 år' })).toBeVisible();
  const pills = page.getByRole('group', { name: 'Gaver' });
  await expect(pills.getByRole('link', { name: 'Hendelser' })).toHaveAttribute(
    'aria-current',
    'page'
  );

  // Another occasion from the menu is still under Hendelser.
  await page.getByRole('button', { name: /Ella 8 år/ }).click();
  await page.getByRole('menuitemradio', { name: /Jul 2026/ }).click();
  await expect(page).toHaveURL(/\/v2\/gifts\/events\/e-jul26$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible();
  await expect(pills.getByRole('link', { name: 'Hendelser' })).toHaveAttribute(
    'aria-current',
    'page'
  );

  // Someone’s history keeps the occasion in the path.
  await page.getByRole('link', { name: 'Jonas Berg' }).click();
  await expect(page).toHaveURL(/\/v2\/gifts\/events\/e-jul26\?person=p-jonas$/);

  await page.getByRole('link', { name: 'Hendelser', exact: true }).first().click();
  await expect(page).toHaveURL(/\/v2\/gifts\/events$/);
});

test('Planlegging switches occasion on its own page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/gifts');
  await page.getByRole('button', { name: /Jul 2026/ }).click(FIRST);
  await page.getByRole('menuitemradio', { name: /Ella 8 år/ }).click();
  await expect(page).toHaveURL(/\/v2\/gifts\?event=e-ella26$/);
  await expect(
    page.getByRole('group', { name: 'Gaver' }).getByRole('link', { name: 'Planlegging' })
  ).toHaveAttribute('aria-current', 'page');
});

test('v1’s link to the ideas opens the plan', async ({ page }) => {
  await page.goto('/v2/gifts/planning');
  await expect(page).toHaveURL(/\/v2\/gifts$/, FIRST);
});

test('wishlists: ours and others’, with the fulfilled ones tucked away', async ({ page }) => {
  await page.goto('/v2/gifts/wishlists');
  await expect(page.getByRole('heading', { name: 'Kari Nordby' })).toBeVisible(FIRST);
  await expect(page.getByRole('heading', { name: 'Ola Nordby' })).toBeVisible();
  await expect(page.getByText('Ingen ønsker ennå')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Jonas Berg' })).toBeVisible();
  await expect(page.getByText('Bok: Lur familiemat')).toBeHidden();
  await page.getByRole('button', { name: 'Vis 1 oppfylte' }).click();
  await expect(page.getByText('Bok: Lur familiemat')).toBeVisible();

  await page.getByRole('button', { name: 'Legg til ønske for Ola Nordby' }).click();
  const sheet = page.getByRole('dialog', { name: 'Legg til ønske' });
  await sheet.getByRole('combobox', { name: 'Ønske' }).fill('Hodelykt');
  await page.getByRole('option', { name: 'Bruk «Hodelykt»' }).click();
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  // Ola had no list: it is made with the first wish.
  expect(sentTo('POST', '/api/gifts/wishlists')).toEqual([
    { contact_uuid: 'p-ola', name: 'Ønskeliste' }
  ]);
  expect(sentTo('POST', '/api/gifts/wishlists/new-uuid/items')).toEqual([
    { title: 'Hodelykt', product_uuid: null, notes: null }
  ]);
});

test('a new product with a picture from PhotoInput', async ({ page }) => {
  await page.goto('/v2/gifts/products');
  await page.getByRole('button', { name: 'Nytt produkt' }).click(FIRST);
  const sheet = page.getByRole('dialog', { name: 'Nytt produkt' });
  await sheet.getByLabel('Produktnavn').fill('Termokopp');
  await sheet.locator('input[type=file]:not([capture])').setInputFiles({
    name: 'kopp.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    )
  });
  await expect(sheet.getByRole('img', { name: 'kopp.png' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('POST', '/api/gifts/products')).toEqual([
    { name: 'Termokopp', default_price: null, url: null, description: null, image_url: null }
  ]);
  expect(sent.some((s) => s.path === '/api/gifts/products/pr-new/image')).toBe(true);
});

test('«Gave» in the + sheet opens the gift sheet for the next occasion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/gifts/wishlists');
  await page
    .getByRole('navigation', { name: 'Hovedmeny' })
    .getByRole('button', { name: 'Legg til' })
    .click(FIRST);
  await page.getByRole('dialog', { name: 'Legg til' }).getByRole('link', { name: 'Gave' }).click();
  const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('combobox', { name: 'Hendelse' })).toHaveValue('e-jul26');
  await expect(page).toHaveURL(/\/v2\/gifts$/);
});

test('products: search by name', async ({ page }) => {
  await page.goto('/v2/gifts/products');
  await expect(page.getByRole('button', { name: /Kaffekvern/ })).toBeVisible(FIRST);
  await page.getByRole('searchbox', { name: 'Søk produkter...' }).fill('kok');
  await expect(page.getByRole('button', { name: /Kaffekvern/ })).toBeHidden();
  await expect(page.getByRole('button', { name: /Kokebok/ })).toBeVisible();
});

test('the person page shows the gift card when Christmas is near', async ({ page }) => {
  const profile = structuredClone(PROFILES['p-ella']);
  if (!profile) throw new Error('no profile');
  profile.sections = { ...(profile.sections as object), gifts: true };
  await page.route(
    (url) => url.pathname === '/api/contacts/p-ella/profile',
    (route) => route.fulfill({ json: profile })
  );
  await page.route(
    (url) => url.pathname === '/api/gifts/history/p-ella',
    (route) =>
      route.fulfill({
        json: {
          ...JONAS_HISTORY,
          planned: [
            {
              ...JONAS_HISTORY.received[0]?.gifts[0],
              uuid: 'g-ella',
              title: 'Malesaker',
              status: 'idea',
              from_wishlist: true
            }
          ]
        }
      })
  );
  await page.goto('/v2/contacts/p-ella');
  const card = page.locator('section.card', {
    has: page.getByRole('heading', { name: 'Gaver', exact: true })
  });
  await expect(card.getByText('Jul om 19 dager')).toBeVisible(FIRST);
  await expect(card.getByRole('link', { name: 'Historikk 31' })).toHaveAttribute(
    'href',
    '/v2/gifts?person=p-ella'
  );
  await expect(card).toContainText('Malesaker');
  await expect(card).toContainText('Fra dere, Jul 2025 · 449 kr');
  await expect(card).toContainText('Dere har gitt Lego de 3 siste julene.');
});

test('no gift card for someone you do not give gifts to', async ({ page }) => {
  await page.goto('/v2/contacts/p-ella');
  await expect(page.getByRole('heading', { level: 1, name: 'Ella Nordby' })).toBeVisible(FIRST);
  await expect(page.getByRole('heading', { name: 'Gaver' })).toHaveCount(0);
});

test('«Del» makes a link to a wishlist, copies it with one tap, and stops it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/gifts/wishlists');
  await expect(page.getByRole('heading', { name: 'Delte lenker' })).toBeVisible(FIRST);
  await expect(page.getByText('2 ønsker · delt med lenke')).toBeVisible();
  const karis = page.getByRole('listitem').filter({ hasText: 'Delt siden 20. november 2026' });
  await expect(karis).toContainText('Kari');
  await karis.getByRole('button', { name: 'Kopier lenken' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lenken er kopiert' })).toBeVisible();

  // Ola has no link: one is made for his list.
  await page.getByRole('button', { name: 'Del ønskelisten til Ola Nordby' }).click();
  const sheet = page.getByRole('dialog', { name: 'Del ønskelister med lenke' });
  await expect(sheet.getByRole('switch', { name: 'Ola Nordby' })).toBeChecked();
  await expect(sheet.getByRole('switch', { name: 'Kari Nordby' })).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Lag lenke' }).click();
  const made = page.getByRole('dialog', { name: 'Delt med lenke' });
  await expect(made.getByText(/\/w\/tok-new$/)).toBeVisible();
  expect(sentTo('POST', '/api/gifts/wishlist-shares')).toEqual([{ contact_uuids: ['p-ola'] }]);
  await made.getByRole('button', { name: 'Kopier lenken' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lenken er kopiert' })).toHaveCount(2);

  await made.getByRole('button', { name: 'Slutt å dele' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Slutt å dele' }).click();
  await expect(made).toBeHidden();
  expect(sentTo('DELETE', '/api/gifts/wishlist-shares/s-new')).toHaveLength(1);
  await expect(page.getByText('Lenken virker ikke lenger')).toBeVisible();
});

test('a link can show more lists, at the same address', async ({ page }) => {
  await page.goto('/v2/gifts/wishlists');
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Delt siden 20. november 2026' })
    .getByRole('button', { name: 'Endre' })
    .click(FIRST);
  const sheet = page.getByRole('dialog', { name: 'Delt med lenke' });
  await expect(sheet.getByText(/\/w\/tok-kari$/)).toBeVisible();
  await sheet.getByRole('switch', { name: 'Ola Nordby' }).check();
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  expect(sentTo('PUT', '/api/gifts/wishlist-shares/s-kari')).toEqual([
    { contact_uuids: ['p-kari', 'p-ola'] }
  ]);
  await expect(page.getByText('Lenken viser nå listene du valgte')).toBeVisible();
});

test('the share sheet at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/gifts/wishlists');
  await page.getByRole('button', { name: 'Del ønskelisten til Kari Nordby' }).click(FIRST);
  const sheet = page.getByRole('dialog', { name: 'Delt med lenke' });
  await expect(sheet.getByText('Delt siden 20. november 2026')).toBeVisible();
  await expect(sheet.getByRole('switch', { name: 'Kari Nordby' })).toBeChecked();
  await expect(page).toHaveScreenshot('gifts-share-phone-light.png');
});

// The page a link shows: no login, no menus, made for the phone.
test.describe('a shared wishlist, opened without a login', () => {
  test.use({ signedIn: false });

  const pictures = (page: Page) =>
    page.waitForFunction(() => [...document.images].every((img) => img.complete));

  for (const theme of ['light', 'dark'] as const) {
    test.describe(theme, () => {
      test.use({ theme });

      test('one person’s list at phone width', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/v2/w/tok-kari');
        await expect(
          page.getByRole('heading', { level: 1, name: 'Ønskelisten til Kari' })
        ).toBeVisible(FIRST);
        await expect(page).toHaveTitle('Ønskelisten til Kari');
        await expect(page.getByRole('navigation', { name: 'Hovedmeny' })).toHaveCount(0);
        const cups = page.getByRole('listitem').filter({ hasText: 'Kaffekopper fra Figgjo' });
        await expect(cups).toContainText('Hvite, gjerne fire');
        await expect(cups).toContainText('450 kr');
        await expect(cups.getByRole('link', { name: 'Se i butikken' })).toHaveAttribute(
          'href',
          'https://www.figgjo.no/'
        );
        await pictures(page);
        await expect(page).toHaveScreenshot(`gifts-public-phone-${theme}.png`, { fullPage: true });
      });

      test('several people’s lists at desktop width', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/v2/w/tok-family');
        await expect(page.getByRole('heading', { level: 1, name: 'Ønskelister' })).toBeVisible(
          FIRST
        );
        await expect(page.getByRole('navigation', { name: 'Hvem' }).getByRole('link')).toHaveText([
          'Jonas',
          'Kari'
        ]);
        await expect(page.getByRole('heading', { level: 2, name: 'Jonas Berg' })).toBeVisible();
        await pictures(page);
        await expect(page).toHaveScreenshot(`gifts-public-desktop-${theme}.png`, {
          fullPage: true
        });
      });
    });
  }

  test('a link that was stopped says so', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/v2/w/stopped');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Denne ønskelisten er ikke delt lenger' })
    ).toBeVisible(FIRST);
  });
});

test('the plan shows what is spent of the budget, set on the occasion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/gifts');
  await expect(page.getByText('av 9 000 kr')).toBeVisible(FIRST);
  await expect(page.getByText('8 352 kr igjen')).toBeVisible();
  await page.getByRole('button', { name: /Jul 2026/ }).click();
  await page.getByRole('menuitem', { name: 'Rediger hendelse' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rediger hendelse' });
  await expect(sheet.getByLabel('Budsjett')).toHaveValue('9000');
  await sheet.getByLabel('Budsjett').fill('10 000');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('PUT', '/api/gifts/events/e-jul26')).toEqual([
    expect.objectContaining({ name: 'Jul 2026', budget: 10000 })
  ]);
});

test('an occasion without a budget offers to set one, and 0 means none', async ({ page }) => {
  await page.goto('/v2/gifts?event=e-ella26');
  await page.getByRole('button', { name: 'Sett budsjett' }).click(FIRST);
  const sheet = page.getByRole('dialog', { name: 'Rediger hendelse' });
  await expect(sheet.getByLabel('Budsjett')).toHaveValue('');
  await sheet.getByLabel('Budsjett').fill('mye');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet.getByText('Skriv et beløp, for eksempel 9000.')).toBeVisible();
  expect(sentTo('PUT', '/api/gifts/events/e-ella26')).toEqual([]);
  // 0 means no budget, as an empty field does.
  await sheet.getByLabel('Budsjett').fill('0');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('PUT', '/api/gifts/events/e-ella26')).toEqual([
    expect.objectContaining({ budget: null })
  ]);
});
