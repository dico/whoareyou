// Gaver with the gift API faked: an occasion's page (draft 03c) at phone and desktop width,
// «Fått», the occasions and the switcher, wishlists and their share links, the page a link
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

// The occasion's page (draft 03c, C): /gifts goes to the next occasion.
test('Gaver opens the next occasion: its recipients, their gifts and status', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts');
  await expect(page).toHaveURL(/\/gifts\/events\/e-jul26/, FIRST);
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible(FIRST);
  await expect(page.getByRole('button', { name: 'Åpne Aud Nordby' })).toBeVisible();
  await expect(page.getByText('Kokebok: Norsk jul')).toBeVisible();
  await expect(page).toHaveScreenshot('gifts-planner-desktop-light.png', { fullPage: true });
});

test('at phone width a recipient opens in a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/events/e-jul26');
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).click(FIRST);
  const sheet = page.getByRole('dialog', { name: 'Jonas Berg' });
  await expect(sheet.getByText('Lego Minecraft Grotten')).toBeVisible();
  await expect(page).toHaveScreenshot('gifts-planner-phone-light.png');
});

test('«Fått»: a line and Enter saves what the family got', async ({ page }) => {
  await page.goto('/gifts/events/e-jul26?modus=fatt');
  // «Legg til gave» on the recipients' card opens a row: Fra, Gave and Lagre
  await page.getByRole('button', { name: 'Ny gave til Kari og Ola' }).click(FIRST);
  const row = page.getByRole('form', { name: 'Ny gave til Kari og Ola' });
  const field = row.getByRole('combobox', { name: 'Gave' });
  await field.fill('Mormor og morfar: ullgenser, bok');
  await field.press('Enter');
  await expect
    .poll(() => sentTo('POST', '/api/gifts/events/e-jul26/received'))
    .toEqual([
      {
        titles: ['ullgenser', 'bok'],
        recipient_uuids: ['p-kari', 'p-ola'],
        giver_text: 'Mormor og morfar'
      }
    ]);
});

// Each page light and dark: colours that only go wrong in the dark show up here. The plan's
// light pictures are taken by the tests above.
const PAGES = [
  ['events-phone', '/gifts/events', 'Ella 8 år', 390],
  ['wishlists-desktop', '/gifts/wishlists', 'Kaffekopper fra Figgjo', 1440],
  ['products-phone', '/gifts/products', 'Kokebok: Norsk jul', 390]
] as const;
const DARK_ONLY = [
  ['planner-desktop', '/gifts/events/e-jul26', 'Kokebok: Norsk jul', 1440],
  ['planner-phone', '/gifts/events/e-jul26', 'Kokebok: Norsk jul', 390]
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
    await page.goto('/gifts/events/e-jul26?add=gift');
    const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
    await expect(sheet.getByText('Ola Nordby')).toBeVisible(FIRST);
    await expect(page).toHaveScreenshot('gifts-sheet-phone-dark.png');
  });
});

test('the gift sheet at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/events/e-jul26?add=gift');
  const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
  await expect(sheet.getByText('Ola Nordby')).toBeVisible();
  await expect(page).toHaveScreenshot('gifts-sheet-phone-light.png');
});

test('in November and December Gaver is in the phone’s bottom bar, and Minner under Mer', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts');
  const bar = page.getByRole('navigation', { name: 'Hovedmeny' });
  await expect(bar.getByRole('link')).toHaveText(['Hjem', 'Personer', 'Gaver', 'Mer'], FIRST);
  await expect(bar.getByRole('link', { name: 'Gaver' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Mer' }).click();
  await page.getByRole('link', { name: 'Minner' }).click();
  await expect(page).toHaveURL(/\/memories$/);
  await expect(bar.getByRole('link', { name: 'Mer' })).toHaveAttribute('aria-current', 'page');
});

test('the rest of the year Minner is in the bottom bar, and Gaver under Mer', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00+02:00'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts');
  const bar = page.getByRole('navigation', { name: 'Hovedmeny' });
  await expect(bar.getByRole('link')).toHaveText(['Hjem', 'Personer', 'Minner', 'Mer'], FIRST);
  await expect(bar.getByRole('link', { name: 'Mer' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Mer' }).click();
  await expect(page.getByRole('link', { name: 'Gaver' })).toBeVisible();
});

test('occasions: coming and past, and a new one starts as Christmas', async ({ page }) => {
  await page.goto('/gifts/events');
  await expect(page.getByRole('heading', { name: 'Kommende' })).toBeVisible(FIRST);
  await expect(page.getByRole('link', { name: /Jul 2026/ })).toHaveAttribute(
    'href',
    '/gifts/events/e-jul26'
  );
  await page.getByRole('button', { name: 'Ny anledning' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Ny hendelse' });
  await expect(sheet.getByLabel('Navn på hendelse')).toHaveValue('Jul 2026');
  await expect(sheet.getByLabel('Dato')).toHaveValue('2026-12-24');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(page).toHaveURL(/\/gifts\/events\/new-uuid$/);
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

test('an occasion is under Anledninger, and ⌄ by its name switches to another', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events');
  await page.getByRole('link', { name: /Ella 8 år/ }).click(FIRST);
  await expect(page).toHaveURL(/\/gifts\/events\/e-ella26$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ella 8 år' })).toBeVisible();
  // The section's bar above the heading: «Gaver» and its parts. Anledninger is the way to
  // the list (darker, not underlined as on the list itself).
  const nav = page.getByRole('main').getByRole('navigation', { name: 'Gaver' });
  await expect(nav.getByRole('link')).toHaveText([
    'Gaver',
    'Anledninger',
    'Ønskelister',
    'Produkter'
  ]);
  const tab = nav.getByRole('link', { name: 'Anledninger' });
  await expect(tab).toHaveAttribute('aria-current', 'true');
  await expect(tab).toHaveAttribute('href', '/gifts/events');

  await page.getByRole('button', { name: 'Bytt anledning' }).click();
  await page.getByRole('menuitemradio', { name: /Jul 2026/ }).click();
  await expect(page).toHaveURL(/\/gifts\/events\/e-jul26$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible();

  // «Ny anledning» is the last in ⌄, and opens the sheet for a new one
  await page.getByRole('button', { name: 'Bytt anledning' }).click();
  const menu = page.getByRole('menu', { name: 'Bytt anledning' });
  await expect(menu.getByRole('menuitem').last()).toHaveText('Ny anledning');
  await menu.getByRole('menuitem', { name: 'Ny anledning' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny hendelse' });
  await expect(sheet.getByLabel('Navn på hendelse')).toHaveValue('Jul 2026');
  await sheet.getByRole('button', { name: 'Avbryt' }).click();

  // The tab goes to the list, with «Ny anledning»
  await tab.click();
  await expect(page).toHaveURL(/\/gifts\/events$/);
  await expect(page.getByRole('button', { name: 'Ny anledning' }).first()).toBeVisible();
});

test('an occasion that is over, with nothing coming, offers the next Christmas', async ({
  page
}) => {
  await page.clock.setFixedTime(new Date('2027-01-10T12:00:00+01:00'));
  await page.goto('/gifts/events/e-jul26');
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible(FIRST);
  await page.getByRole('button', { name: 'Planlegg Jul 2027' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny hendelse' });
  await expect(sheet.getByLabel('Navn på hendelse')).toHaveValue('Jul 2027');
});

test('old links: ?event= and v1’s ideas go to the occasion’s page', async ({ page }) => {
  await page.goto('/gifts?event=e-ella26');
  await expect(page).toHaveURL(/\/gifts\/events\/e-ella26$/, FIRST);
  await page.goto('/gifts/planning');
  await expect(page).toHaveURL(/\/gifts\/events\/e-jul26$/, FIRST);
});

test('wishlists: ours and others’, with the fulfilled ones tucked away', async ({ page }) => {
  await page.goto('/gifts/wishlists');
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
    { title: 'Hodelykt', product_uuid: null, notes: null, on_shared_links: true }
  ]);
});

test('a new product with a picture from PhotoInput', async ({ page }) => {
  await page.goto('/gifts/products');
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
  await page.goto('/gifts/wishlists');
  await page
    .getByRole('navigation', { name: 'Hovedmeny' })
    .getByRole('button', { name: 'Legg til' })
    .click(FIRST);
  await page.getByRole('dialog', { name: 'Legg til' }).getByRole('link', { name: 'Gave' }).click();
  const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('combobox', { name: 'Hendelse' })).toHaveValue('e-jul26');
  // Gaver is the next occasion's page
  await expect(page).toHaveURL(/\/gifts\/events\/e-jul26$/);
});

test('products: search by name', async ({ page }) => {
  await page.goto('/gifts/products');
  // Each product links to its own page
  await expect(page.getByRole('link', { name: /Kaffekvern/ })).toBeVisible(FIRST);
  await page.getByRole('searchbox', { name: 'Søk produkter...' }).fill('kok');
  await expect(page.getByRole('link', { name: /Kaffekvern/ })).toBeHidden();
  await expect(page.getByRole('link', { name: /Kokebok/ })).toBeVisible();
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
  await page.goto('/contacts/p-ella');
  const card = page.locator('section.card', {
    has: page.getByRole('heading', { name: 'Gaver', exact: true })
  });
  await expect(card.getByText('Jul om 19 dager')).toBeVisible(FIRST);
  await expect(card.getByRole('link', { name: 'Historikk 31' })).toHaveAttribute(
    'href',
    '/gifts?person=p-ella'
  );
  await expect(card).toContainText('Malesaker');
  await expect(card).toContainText('Fra dere, Jul 2025 · 449 kr');
  await expect(card).toContainText('Dere har gitt Lego de 3 siste julene.');
});

test('no gift card for someone you do not give gifts to', async ({ page }) => {
  await page.goto('/contacts/p-ella');
  await expect(page.getByRole('heading', { level: 1, name: 'Ella Nordby' })).toBeVisible(FIRST);
  await expect(page.getByRole('heading', { name: 'Gaver' })).toHaveCount(0);
});

test('«Del» makes a link to a wishlist, copies it with one tap, and stops it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/wishlists');
  // The links are in the «Del» sheet, and the button says how many there are
  await page.getByRole('button', { name: /^Del\s*2$/ }).click(FIRST);
  const all = page.getByRole('dialog', { name: 'Del ønskelister med lenke' });
  const karis = all
    .getByRole('region', { name: 'Delte lenker' })
    .getByRole('listitem')
    .filter({ hasText: 'Delt siden 20. november 2026' });
  await expect(karis).toContainText('Kari');
  await karis.getByRole('button', { name: 'Kopier lenken' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lenken er kopiert' })).toBeVisible();
  await all.getByRole('button', { name: 'Avbryt' }).click();
  await expect(all).toBeHidden();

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
  await page.goto('/gifts/wishlists');
  await page.getByRole('button', { name: /^Del\s*2$/ }).click(FIRST);
  await page
    .getByRole('region', { name: 'Delte lenker' })
    .getByRole('listitem')
    .filter({ hasText: 'Delt siden 20. november 2026' })
    .getByRole('button', { name: 'Endre' })
    .click();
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
  await page.goto('/gifts/wishlists');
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
        await page.goto('/w/tok-kari');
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
        await page.goto('/w/tok-family');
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
    await page.goto('/w/stopped');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Denne ønskelisten er ikke delt lenger' })
    ).toBeVisible(FIRST);
  });
});

test('the shared cap is set on the occasion, from ⋯', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await page.getByRole('button', { name: 'Flere valg' }).click(FIRST);
  await page.getByRole('menuitem', { name: 'Endre felles tak' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rediger hendelse' });
  await expect(sheet.getByLabel('Budsjett')).toHaveValue('9000');
  await sheet.getByLabel('Budsjett').fill('10 000');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('PUT', '/api/gifts/events/e-jul26')).toEqual([
    expect.objectContaining({ name: 'Jul 2026', budget: 10000 })
  ]);
});

test('an occasion without a cap offers to set one, and 0 means none', async ({ page }) => {
  await page.goto('/gifts/events/e-ella26');
  await page.getByRole('button', { name: 'Flere valg' }).click(FIRST);
  await page.getByRole('menuitem', { name: 'Sett felles tak' }).click();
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
