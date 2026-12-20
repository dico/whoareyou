// Gaver with the gift API faked: an occasion's page (draft 03c) at phone and desktop width,
// «Fått», the occasions and the switcher, wishlists and their share links, the page a link
// shows without a login, products and the person page's card.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts, JONAS_HISTORY, PLANNING, WISHLIST_ITEMS, type Sent } from './gifts.ts';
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
    await expect(sheet.getByText('Ola N.', { exact: true })).toBeVisible(FIRST);
    await expect(page).toHaveScreenshot('gifts-sheet-phone-dark.png');
  });
});

test('the gift sheet at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/events/e-jul26?add=gift');
  const sheet = page.getByRole('dialog', { name: 'Legg til gave' });
  await expect(sheet.getByText('Ola N.', { exact: true })).toBeVisible();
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
    'Produkter',
    'Handleliste'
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

// «Skriv ut» on an occasion with only ideas gave a white sheet and a 500 behind it (the
// owner's note, 9 Dec). From ⋯ the list is drawn before the browser prints; Ctrl+P draws it
// on beforeprint.
const IDEAS_ONLY = {
  ...PLANNING,
  recipients: PLANNING.recipients.map((r, i) => ({
    ...r,
    gifts: r.gifts.map((g) => ({ ...g, status: 'idea', price: null })),
    status: r.gifts.length ? 'idea' : 'none',
    spent: 0,
    // A child in the household: its gifts are blurred, and «Skriv ut» says so in a toast.
    hidden_from: i === 4 ? 'p-kari' : null
  })),
  totals: { ...PLANNING.totals, ready: 0, spent: 0 },
  money: { budget: 0, spent: 0, planned: 0 }
};

for (const [how, width] of [
  ['⋯', 1440],
  ['⋯ on a phone', 390],
  ['Ctrl+P', 1440]
] as const) {
  test(`«Skriv ut» on an occasion with only ideas draws the list (${how})`, async ({ page }) => {
    await page.route('**/api/gifts/planning*', (route) => route.fulfill({ json: IDEAS_ONLY }));
    // The browser's print, kept: what was on the paper when it was called.
    await page.addInitScript(() => {
      window.print = () => {
        document.body.dataset.printed = document.querySelector('.gift-print h1')?.textContent ?? '';
        window.dispatchEvent(new Event('beforeprint'));
      };
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/gifts/events/e-jul26');
    await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible(FIRST);
    if (how === 'Ctrl+P') {
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    } else {
      await page.getByRole('button', { name: 'Flere valg' }).click();
      // On a phone the menu is a sheet of buttons.
      await (
        width < 768
          ? page.getByRole('dialog').getByRole('button', { name: 'Skriv ut' })
          : page.getByRole('menuitem', { name: 'Skriv ut' })
      ).click();
      await expect(page.locator('body')).toHaveAttribute('data-printed', 'Jul 2026');
    }
    // Paper is narrower than a screen: an A4 page is laid out as a phone.
    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize({ width: 718, height: 1000 });
    const paper = page.locator('.gift-print');
    await expect(paper.locator('h1')).toHaveText('Jul 2026');
    await expect(paper.getByText('Lego Minecraft Grotten')).toBeVisible();
    await expect(paper.getByText('Skjult gave')).toBeVisible();
    expect(errors).toEqual([]);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(paper).toHaveCount(0);
    await page.emulateMedia({ media: 'screen' });
    await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible();
  });
}

// «Fra» was left empty in «Vi gir», so who gave what was wrong (the owner's note, 9 Dec): a new
// gift is from the household, a gift nobody gave is marked and can be filtered to, and «Fra»
// has the household and each of them in one tap.
test('«Fra»: the household by default, a marker and a filter for gifts without a giver', async ({
  page
}) => {
  const noGiver = {
    ...PLANNING,
    recipients: PLANNING.recipients.map((r) => ({
      ...r,
      gifts: r.gifts.map((g) =>
        g.uuid === 'g-kokebok'
          ? {
              ...g,
              givers: [],
              recipients: [
                {
                  type: 'contact',
                  uuid: 'p-aud',
                  first_name: 'Aud',
                  last_name: 'Nordby',
                  avatar: null
                }
              ]
            }
          : g
      )
    }))
  };
  await page.route('**/api/gifts/planning*', (route) => route.fulfill({ json: noGiver }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  const filter = page.getByRole('button', { name: '1 uten giver' });
  await filter.click(FIRST);
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Åpne Mats Berg' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Ingen giver på Kokebok: Norsk jul/ }).click();

  // «fra?» opens the gift's panel, where «Fra» is saved at once.
  const panel = page.getByRole('region', { name: 'Gaven Kokebok: Norsk jul' });
  const quick = panel.getByRole('group', { name: 'Hvem den er fra' });
  await expect(quick.getByRole('button', { name: 'Hele husstanden' })).toBeVisible();
  await quick.getByRole('button', { name: 'Kari' }).click();
  await expect(quick.getByRole('button', { name: 'Kari' })).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => sentTo('PUT', '/api/gifts/orders/g-kokebok'))
    .toEqual([expect.objectContaining({ giver_uuids: ['p-kari'] })]);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // A new gift in the row's field is from Kari and Ola.
  await filter.click();
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).click();
  // Aud's row is still open from the filter; Jonas comes first.
  const idea = page
    .getByRole('combobox', { name: 'Legg til produkt (søk eller lim inn lenke)' })
    .first();
  await idea.fill('Bok om fugler');
  await idea.press('Enter');
  await expect
    .poll(() => sentTo('POST', '/api/gifts/orders'))
    .toEqual([
      expect.objectContaining({
        title: 'Bok om fugler',
        recipient_uuids: ['p-jonas'],
        giver_uuids: ['p-kari', 'p-ola']
      })
    ]);
});

// A gift and its product in one place (the owner's note, 12 Dec): the gift's name on the plan
// opens its panel, each field saves when it changes, and «Slett gaven» asks first.
test('a gift opens in the panel with its product, and its fields save in place', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  // One gift on a closed row: its name opens it.
  await page.getByRole('button', { name: 'Ullsokker', exact: true }).click(FIRST);
  const panel = page.getByRole('region', { name: 'Gaven Ullsokker' });
  await expect(panel.getByRole('button', { name: 'Koble til produkt' })).toBeVisible();

  await panel.getByRole('group', { name: 'Status' }).getByRole('button', { name: 'Gitt' }).click();
  await expect(panel.getByText('Lagret')).toBeVisible();
  const price = panel.getByRole('textbox', { name: /Pris/ });
  await price.fill('299');
  await price.press('Enter');
  await expect
    .poll(() => sentTo('PUT', '/api/gifts/orders/g-sokker'))
    .toEqual([{ status: 'given' }, { price: 299 }]);

  await panel.getByRole('button', { name: 'Slett gaven' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Slett' }).click();
  await expect(panel).toBeHidden();
  expect(sent.some((s) => s.method === 'DELETE' && s.path === '/api/gifts/orders/g-sokker')).toBe(
    true
  );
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

test('a wish opens in its own panel: the product, the notes, the switches, ⋯ and «Slett ønske»', async ({
  page
}) => {
  const uuid = '3f6b1c2e-8d4a-4f1b-9c7e-2a5d6e8f0b14';
  const name = 'U.S. Polo Assn. Pique Polo';
  await page.route('**/api/gifts/wishlists/w-kari', (route) =>
    route.fulfill({
      json: {
        wishlist: {
          uuid: 'w-kari',
          name: 'Ønskeliste',
          contact_uuid: 'p-kari',
          first_name: 'Kari',
          last_name: 'Nordby'
        },
        items: [
          { ...WISHLIST_ITEMS['w-kari']?.[0], title: name, product_uuid: uuid },
          ...(WISHLIST_ITEMS['w-kari'] ?? []).slice(1)
        ]
      }
    })
  );
  await page.route(`**/api/gifts/products/${uuid}`, (route) =>
    route.fulfill({
      json: {
        product: {
          uuid,
          name,
          description: 'Piké i bomull, marineblå',
          url: 'https://www.zalando.no/polo',
          image_url: null,
          default_price: '450.00',
          currency_code: 'NOK'
        },
        links: [
          {
            id: 1,
            url: 'https://www.boozt.com/no/polo',
            store_name: 'Boozt',
            price: '399.00'
          }
        ],
        orders: [],
        wishlist_items: [
          {
            id: 10,
            wishlist_uuid: 'w-kari',
            title: name,
            notes: null,
            is_fulfilled: false,
            contact_uuid: 'p-kari',
            first_name: 'Kari',
            last_name: 'Nordby'
          },
          {
            id: 20,
            wishlist_uuid: 'w-ola',
            title: name,
            notes: null,
            is_fulfilled: false,
            contact_uuid: 'p-ola',
            first_name: 'Ola',
            last_name: 'Nordby'
          }
        ]
      }
    })
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/wishlists');
  // No pen and no house on the row: the row opens the wish.
  await expect(page.getByRole('button', { name: /Bare hjemme/ })).toHaveCount(0, FIRST);
  await page.getByRole('button', { name }).click(FIRST);
  const panel = page.getByRole('region', { name: `Ønsket ${name}` });
  await expect(panel.getByRole('heading', { name })).toBeVisible();
  await expect(panel.getByText('Kari ønsker seg')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Endre' })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Åpne produkt' })).toHaveAttribute(
    'href',
    `/gifts/products/${uuid}`
  );
  // Two shops: folded under «Butikklenker (2)» until it is opened.
  await expect(panel.getByRole('link', { name: /Boozt/ })).toBeHidden();
  await panel.getByRole('button', { name: 'Butikklenker (2)' }).click();
  await expect(panel.getByRole('link', { name: /Boozt/ })).toBeVisible();
  await expect(panel.getByRole('link', { name: /zalando\.no/ })).toBeVisible();
  await expect(panel.getByText('Ola Nordby')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Ønsket', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name })).toHaveAttribute('aria-current', 'true');
  await expect(page).toHaveURL(/\/gifts\/wishlists$/);
  await page.screenshot({ path: 'test-results/wish-panel-desktop.png' });

  // Its left edge makes it wider, and the width is kept (for every quick look).
  const handle = page
    .locator('.peek:popover-open')
    .getByRole('separator', { name: 'Dra for å endre bredden' });
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(handle).toHaveAttribute('aria-valuenow', '416');
  expect(await page.evaluate(() => localStorage.getItem('way2-width:peek'))).toBe('416');

  // The wish's own fields save as they change: the notes when the field is left.
  const put = () => sentTo('PUT', '/api/gifts/wishlists/w-kari/items/10');
  await panel.getByRole('textbox', { name: 'Notater' }).fill('Str. M');
  await panel.getByRole('switch', { name: 'Del utenfor husstanden' }).uncheck();
  await expect.poll(put).toEqual([{ notes: 'Str. M' }, { on_shared_links: false }]);
  await expect(panel.getByText('Lagret')).toBeVisible();
  await panel.getByRole('switch', { name: 'Oppfylt' }).check();
  await expect.poll(put).toHaveLength(3);
  expect(put()[2]).toEqual({ is_fulfilled: true });

  // ⋯ has what is rarer: another product for this wish, or merging the product.
  await panel.getByRole('button', { name: 'Flere valg' }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Slå sammen med et annet produkt' })
  ).toBeVisible();
  await page.screenshot({ path: 'test-results/wish-panel-menu.png' });
  await page.getByRole('menuitem', { name: 'Bytt produkt' }).click();
  const swap = page.getByRole('dialog', { name: 'Bytt produkt' });
  await swap.getByRole('combobox', { name: 'Nytt produkt' }).fill('Hodelykt');
  await page.getByRole('option', { name: 'Bruk «Hodelykt»' }).click();
  await swap.getByRole('button', { name: 'Bytt produkt' }).click();
  await expect(swap).toBeHidden();
  expect(put()[3]).toEqual({ title: 'Hodelykt', product_uuid: null });

  // Escape closes it, and another wish opens in its place.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: /^Ullpledd/ }).click();
  const other = page.getByRole('region', { name: 'Ønsket Ullpledd' });
  await expect(other.getByRole('textbox', { name: 'Notater' })).toHaveValue('Grått eller blått');
  await other.getByRole('button', { name: 'Slett ønske' }).click();
  await page
    .getByRole('alertdialog', { name: 'Slett ønske' })
    .getByRole('button', { name: 'Slett', exact: true })
    .click();
  await expect(other).toBeHidden();
  expect(sentTo('DELETE', '/api/gifts/wishlists/w-kari/items/11')).toHaveLength(1);
});

test('at phone width the wish opens as a sheet from the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/wishlists');
  await page.getByRole('button', { name: /^Kaffekopper fra Figgjo/ }).click(FIRST);
  const panel = page.getByRole('region', { name: 'Ønsket Kaffekopper fra Figgjo' });
  await expect(panel.getByRole('switch', { name: 'Del utenfor husstanden' })).toBeChecked();
  await expect(panel.getByRole('button', { name: 'Slett ønske' })).toBeVisible();
  await page.screenshot({ path: 'test-results/wish-panel-phone.png' });
  // A wish from before everything was a product gets one here.
  await panel.getByRole('button', { name: 'Koble til produkt' }).click();
  await expect(page.getByRole('dialog', { name: 'Koble til produkt' })).toBeVisible();
  await page.screenshot({ path: 'test-results/wish-panel-phone-link.png' });
});

test('a product’s panel: ⋯ for merging, shops folded, a gift and a wish open from it', async ({
  page
}) => {
  const person = (uuid: string, first_name: string, last_name: string) => ({
    type: 'contact',
    uuid,
    first_name,
    last_name,
    avatar: null
  });
  await page.route('**/api/gifts/products/pr-kvern', (route) =>
    route.fulfill({
      json: {
        product: {
          uuid: 'pr-kvern',
          name: 'Kaffekvern',
          description: null,
          url: 'https://www.kaffekvern.no/k1',
          image_url: null,
          default_price: '1290.00',
          currency_code: 'NOK'
        },
        links: [
          { id: 1, url: 'https://www.elkjop.no/k1', store_name: 'Elkjøp', price: '1190.00' },
          { id: 2, url: 'https://www.power.no/k1', store_name: 'Power', price: '1249.00' }
        ],
        orders: [
          {
            uuid: 'g-kvern',
            title: 'Kaffekvern',
            status: 'given',
            order_type: 'outgoing',
            price: '1190.00',
            notes: null,
            visibility: 'shared',
            giver_name: null,
            created_at: '2025-12-24T10:00:00.000Z',
            event_uuid: 'e-jul25',
            event_name: 'Jul 2025',
            event_date: '2025-12-24',
            givers: [person('p-kari', 'Kari', 'Nordby')],
            recipients: [person('p-jonas', 'Jonas', 'Berg')]
          }
        ],
        wishlist_items: [
          {
            id: 10,
            wishlist_uuid: 'w-kari',
            title: 'Kaffekopper fra Figgjo',
            notes: 'Hvite',
            is_fulfilled: false,
            contact_uuid: 'p-kari',
            first_name: 'Kari',
            last_name: 'Nordby',
            avatar: null
          }
        ]
      }
    })
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/products');
  await page.getByRole('link', { name: /Kaffekvern/ }).click(FIRST);
  const panel = page.getByRole('region', { name: 'Produktet Kaffekvern' });
  await expect(panel.getByRole('button', { name: 'Endre' })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Åpne produkt' })).toBeVisible();
  // Merging is in ⋯, not a button of its own.
  await expect(panel.getByRole('button', { name: /Slå sammen/ })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Flere valg' }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Slå sammen med et annet produkt' })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  // Each part folds under its heading with a count; the product's panel opens the shops.
  const shops = panel.getByRole('button', { name: 'Butikklenker (3)' });
  await expect(shops).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.getByRole('link', { name: /Elkjøp/ })).toBeVisible();
  await shops.click();
  await expect(panel.getByRole('link', { name: /Elkjøp/ })).toBeHidden();
  await shops.click();
  await expect(panel.getByRole('link', { name: /Elkjøp/ })).toBeVisible();
  await page.screenshot({ path: 'test-results/product-panel-desktop.png' });

  // A gift in the history opens in the panel, its product on top, with a way back.
  await panel.getByRole('button', { name: /Jonas Berg/ }).click();
  const gift = page.getByRole('region', { name: 'Gaven Kaffekvern' });
  await expect(gift.getByRole('group', { name: 'Status' })).toBeVisible();
  await expect(gift.getByRole('button', { name: 'Endre produkt' })).toBeVisible();
  await gift.getByRole('button', { name: 'Tilbake til produktet' }).click();
  await expect(panel.getByRole('button', { name: 'Endre' })).toBeVisible();

  // A wish opens in the wish's panel, in place of the product's.
  await panel.getByRole('button', { name: /Kari Nordby/ }).click();
  const wish = page.getByRole('region', { name: 'Ønsket Kaffekopper fra Figgjo' });
  await expect(wish.getByRole('switch', { name: 'Del utenfor husstanden' })).toBeVisible();
  await expect(panel).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: /Kaffekvern/ }).click();
  await expect(panel.getByRole('button', { name: 'Endre' })).toBeVisible();
  await page.screenshot({ path: 'test-results/product-panel-phone.png' });
});

test('a sheet that starts with a search has the cursor in it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await page.getByRole('button', { name: 'Legg til mottaker' }).click(FIRST);
  const recipient = page.getByRole('dialog', { name: 'Ny mottaker' });
  await expect(recipient.getByRole('combobox', { name: 'Hvem' })).toBeFocused();
  await page.keyboard.type('Nab');
  await expect(recipient.getByRole('combobox', { name: 'Hvem' })).toHaveValue('Nab');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(recipient).toBeHidden();

  // A new wish starts in «Ønske», also the second time the sheet opens.
  await page.goto('/gifts/wishlists');
  await page.getByRole('button', { name: 'Legg til ønske for Ola Nordby' }).click(FIRST);
  const wish = page.getByRole('dialog', { name: 'Legg til ønske' });
  await expect(wish.getByRole('combobox', { name: 'Ønske' })).toBeFocused();
  await wish.getByRole('button', { name: 'Avbryt' }).click();
  await expect(wish).toBeHidden();
  await page.getByRole('button', { name: 'Legg til ønske for Ola Nordby' }).click();
  await expect(wish.getByRole('combobox', { name: 'Ønske' })).toBeFocused();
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
    {
      name: 'Termokopp',
      default_price: null,
      is_amount: false,
      url: null,
      description: null,
      image_url: null
    }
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
  // A link with a note is named by it; whose lists and since when come under it
  await expect(all.getByRole('listitem').filter({ hasText: 'Delt med bestemor' })).toContainText(
    'Jonas og Kari · Delt siden 1. desember 2026'
  );
  await karis.getByRole('button', { name: 'Kopier lenken' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lenken er kopiert' })).toBeVisible();
  await all.getByRole('button', { name: 'Avbryt' }).click();
  await expect(all).toBeHidden();

  // Ola has no link: one is made for his list.
  await page.getByRole('button', { name: 'Del ønskelisten til Ola Nordby' }).click();
  const sheet = page.getByRole('dialog', { name: 'Del ønskelister med lenke' });
  await expect(sheet.getByRole('switch', { name: 'Ola Nordby' })).toBeChecked();
  await expect(sheet.getByRole('switch', { name: 'Kari Nordby' })).not.toBeChecked();
  await sheet.getByRole('textbox', { name: /^Notat/ }).fill(' Delt med farmor ');
  await sheet.getByRole('button', { name: 'Lag lenke' }).click();
  const made = page.getByRole('dialog', { name: 'Delt med lenke' });
  await expect(made.getByText(/\/w\/tok-new$/)).toBeVisible();
  expect(sentTo('POST', '/api/gifts/wishlist-shares')).toEqual([
    { contact_uuids: ['p-ola'], note: 'Delt med farmor' }
  ]);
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
    { contact_uuids: ['p-kari', 'p-ola'], note: null }
  ]);
  await expect(page.getByText('Lenken viser nå listene du valgte')).toBeVisible();

  // A note alone can be saved too («Endre» on a link to say who got it)
  await sheet.getByRole('textbox', { name: /^Notat/ }).fill('Delt med Ola');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  expect(sentTo('PUT', '/api/gifts/wishlist-shares/s-kari')).toHaveLength(2);
  expect(sentTo('PUT', '/api/gifts/wishlist-shares/s-kari')[1]).toEqual({
    contact_uuids: ['p-kari', 'p-ola'],
    note: 'Delt med Ola'
  });
  await expect(page.getByText('Notatet er lagret')).toBeVisible();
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

test('the occasion’s budget is set from ⋯', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await page.getByRole('button', { name: 'Flere valg' }).click(FIRST);
  await page.getByRole('menuitem', { name: 'Endre budsjett' }).click();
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
  await page.goto('/gifts/events/e-jul25');
  await page.getByRole('button', { name: 'Flere valg' }).click(FIRST);
  await page.getByRole('menuitem', { name: 'Sett budsjett' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rediger hendelse' });
  await expect(sheet.getByLabel('Budsjett')).toHaveValue('');
  await sheet.getByLabel('Budsjett').fill('mye');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet.getByText('Skriv et beløp, for eksempel 9000.')).toBeVisible();
  expect(sentTo('PUT', '/api/gifts/events/e-jul25')).toEqual([]);
  // 0 means no budget, as an empty field does.
  await sheet.getByLabel('Budsjett').fill('0');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sentTo('PUT', '/api/gifts/events/e-jul25')).toEqual([
    expect.objectContaining({ budget: null })
  ]);
});

test('an occasion that only receives has only «Fått», with the honoree’s card first', async ({
  page
}) => {
  await page.goto('/gifts/events/e-ella26');
  // «Kun mottatte gaver»: no Gitt or Forslag, no list to fill, no budget.
  await expect(page.getByRole('button', { name: /^Per mottaker/ })).toBeVisible(FIRST);
  await expect(page.getByRole('button', { name: /^Gitt/ })).toBeHidden();
  await expect(page.getByRole('button', { name: /^Forslag/ })).toBeHidden();
  await expect(page.getByText('Ella Nordby').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Legg til mottaker' })).toBeHidden();
  await page.getByRole('button', { name: 'Flere valg' }).click();
  await expect(page.getByRole('menuitem', { name: 'Sett budsjett' })).toBeHidden();
  await expect(page.getByRole('menuitem', { name: 'Endre anledningen' })).toBeVisible();
});
