// Infoskjerm: the screens in Innstillinger (pictures, a new screen with its link, turning one
// off, a new link and deleting), and the TV screen itself, without a login and outside the
// app's frame: the slideshow and the feed as v1 showed them, and a screen that is turned off.
import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, desktop: 1440 } as const;
const TV = { width: 1280, height: 720 };

/** The card with the list of screens. */
const listOf = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: 'Skjermer' }) });

type Screen = Record<string, unknown> & { uuid: string; name: string; is_active: boolean };
type Sent = { method: string; path: string; body: unknown };

function screen(fields: Partial<Screen> & Pick<Screen, 'uuid' | 'name'>): Screen {
  return {
    token: `tok-${fields.uuid}`,
    is_active: true,
    contact_uuids: ['p-ella'],
    visibility_filter: 'shared',
    days_back: null,
    display_mode: 'slideshow',
    slide_interval: 15,
    show_body: false,
    show_contact_name: true,
    show_reactions: false,
    show_comments: false,
    show_date: true,
    max_posts: 3,
    shuffle: false,
    include_sensitive: false,
    feed_layout: 'horizontal',
    multi_image: 'rotate',
    image_fit: 'contain',
    last_accessed_at: null,
    created_at: '2026-11-01T10:00:00.000Z',
    ...fields
  };
}

const SCREENS = [
  screen({
    uuid: 'stua',
    name: 'Stua',
    contact_uuids: ['p-ella', 'p-ola', 'p-leif'],
    days_back: 90,
    show_body: true,
    last_accessed_at: '2026-12-04T18:00:00.000Z'
  }),
  screen({ uuid: 'hytta', name: 'Hytta', is_active: false, display_mode: 'feed' })
];

/** The screens' routes in Innstillinger, answering like v1's and keeping what is sent. */
async function fakeScreens(page: Page) {
  const screens = structuredClone(SCREENS);
  const sent: Sent[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/api/signage'),
    async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      const body = route.request().postDataJSON() as Record<string, unknown> | null;
      if (method !== 'GET') sent.push({ method, path: url.pathname, body });
      if (url.pathname === '/api/signage') {
        if (method === 'GET') return route.fulfill({ json: { screens } });
        const made = screen({ ...body, uuid: 'ny', name: String(body?.name), token: 'tok-ny' });
        screens.unshift(made);
        return route.fulfill({ status: 201, json: { screen: made } });
      }
      const [, uuid = '', action] = /^\/api\/signage\/([^/]+)(?:\/(.+))?$/.exec(url.pathname) ?? [];
      const found = screens.find((s) => s.uuid === uuid);
      if (!found) return route.fulfill({ status: 404, json: { error: 'Screen not found' } });
      if (action === 'regenerate-token') {
        found.token = `tok-${uuid}-2`;
        return route.fulfill({ json: { token: found.token } });
      }
      if (method === 'PATCH') {
        Object.assign(found, body);
        return route.fulfill({ json: { screen: found } });
      }
      if (method === 'DELETE') {
        screens.splice(screens.indexOf(found), 1);
        return route.fulfill({ json: { success: true } });
      }
      return route.fulfill({ status: 404, json: { error: 'Not found' } });
    }
  );
  return { sent };
}

test.describe('Innstillinger → Infoskjerm', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  });

  for (const theme of ['light', 'dark'] as const) {
    test.describe(theme, () => {
      test.use({ theme });
      for (const [device, width] of Object.entries(WIDTHS)) {
        if (theme === 'dark' && device === 'phone') continue;
        test(`the screens at ${device} width`, async ({ page }) => {
          await fakeScreens(page);
          await page.setViewportSize({ width, height: 900 });
          await page.goto('/v2/settings/signage');
          await expect(page.getByText('Hytta', { exact: true })).toBeVisible({ timeout: 15_000 });
          await expect(page).toHaveScreenshot(`signage-settings-${device}-${theme}.png`, {
            fullPage: true
          });
        });
      }
    });
  }

  test('each screen says how it shows and when it was last seen', async ({ page }) => {
    await fakeScreens(page);
    await page.goto('/v2/settings/signage');
    const list = listOf(page);
    await expect(list.getByText('Bildekarusell · 3 personer · Siste 3 måneder')).toContainText(
      'Sist vist i går'
    );
    await expect(list.getByText('Innleggsfeed · 1 person · Alle innlegg')).toBeVisible();
    await expect(list.getByText('Av', { exact: true })).toBeVisible();
  });

  test('a new screen is made with its people and settings, and shows its link', async ({
    page
  }) => {
    const { sent } = await fakeScreens(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/v2/settings/signage');
    await page.getByRole('button', { name: 'Ny skjerm' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Ny skjerm' });

    // Name and people are needed
    await sheet.getByRole('button', { name: 'Opprett skjerm' }).click();
    await expect(sheet.getByText('Gi skjermen et navn')).toBeVisible();
    await expect(sheet.getByText('Velg minst én person')).toBeVisible();

    await sheet.getByRole('textbox', { name: 'Navn' }).fill('Kjøkkenet');
    await sheet.getByRole('combobox', { name: 'Legg til en person' }).fill('ella');
    await page.getByRole('option', { name: 'Ella Nordby' }).click();
    await sheet.getByRole('combobox', { name: 'Legg til en person' }).fill('ola');
    await page.getByRole('option', { name: 'Ola Nordby' }).click();
    await expect(sheet.getByText('Ella Nordby')).toBeVisible();
    await sheet.getByRole('button', { name: 'Innleggsfeed' }).click();
    await sheet.getByRole('button', { name: 'Vertikal' }).click();
    await sheet.getByRole('combobox', { name: 'Innlegg om gangen' }).selectOption('2');
    await sheet.getByRole('combobox', { name: 'Tidsperiode' }).selectOption({ label: 'Siste år' });
    await sheet.getByRole('switch', { name: 'Innleggstekst' }).check();
    await expect(sheet).toHaveScreenshot('signage-sheet-desktop-light.png');
    await sheet.getByRole('button', { name: 'Opprett skjerm' }).click();

    await expect(page.getByRole('dialog', { name: 'Skjermen er klar!' })).toBeVisible();
    await expect(page.getByTestId('screen-link')).toHaveText(/^http:\/\/[^/]+\/signage\/tok-ny$/);
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/signage',
        body: {
          name: 'Kjøkkenet',
          contact_uuids: ['p-ella', 'p-ola'],
          display_mode: 'feed',
          days_back: 365,
          slide_interval: 15,
          visibility_filter: 'shared',
          feed_layout: 'vertical',
          max_posts: 2,
          multi_image: 'rotate',
          image_fit: 'contain',
          show_contact_name: true,
          show_body: true,
          show_date: true,
          show_reactions: false,
          show_comments: false,
          shuffle: false
        }
      }
    ]);
    await page.getByRole('button', { name: 'Ferdig' }).click();
    await expect(listOf(page).getByText('Kjøkkenet', { exact: true })).toBeVisible();
  });

  test('a screen is changed, turned off, given a new link and deleted', async ({ page }) => {
    const { sent } = await fakeScreens(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/v2/settings/signage');
    const list = listOf(page);

    await list.getByRole('button', { name: 'Rediger skjerm' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Rediger skjerm' });
    await expect(sheet.getByRole('textbox', { name: 'Navn' })).toHaveValue('Stua');
    await expect(sheet.getByText('Leif Nordby')).toBeVisible();
    await sheet
      .getByRole('combobox', { name: 'Tid per bilde' })
      .selectOption({ label: '30 sekunder' });
    await sheet.getByRole('button', { name: 'Lagre' }).click();
    await expect(sheet).toBeHidden();
    expect(sent.at(-1)).toMatchObject({
      method: 'PATCH',
      path: '/api/signage/stua',
      body: { name: 'Stua', slide_interval: 30, days_back: 90, show_body: true }
    });

    await list.getByRole('button', { name: 'Mer for Stua' }).click();
    await page.getByRole('menuitem', { name: 'Slå av' }).click();
    expect(sent.at(-1)).toEqual({
      method: 'PATCH',
      path: '/api/signage/stua',
      body: { is_active: false }
    });
    await expect(list.getByText('Av', { exact: true })).toHaveCount(2);

    await list.getByRole('button', { name: 'Mer for Stua' }).click();
    await page.getByRole('menuitem', { name: 'Ny lenke' }).click();
    await page
      .getByRole('alertdialog', { name: 'Lage en ny lenke?' })
      .getByRole('button', { name: 'Ny lenke' })
      .click();
    await expect(page.getByText('Ny lenke er laget')).toBeVisible();
    expect(sent.at(-1)).toMatchObject({
      method: 'POST',
      path: '/api/signage/stua/regenerate-token'
    });

    await list.getByRole('button', { name: 'Mer for Hytta' }).click();
    await page.getByRole('menuitem', { name: 'Slett skjerm' }).click();
    await page
      .getByRole('alertdialog', { name: 'Slette skjermen?' })
      .getByRole('button', { name: 'Slett skjerm' })
      .click();
    await expect(list.getByText('Hytta', { exact: true })).toBeHidden();
    expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/signage/hytta' });
  });
});

// ── The TV screen ──────────────────────────────────────────────────────────

const COLOURS: Record<string, [string, string]> = {
  ski: ['#4f7cac', '#c0d6df'],
  hytte: ['#7a5c3e', '#e8c39e'],
  fjord: ['#2d6a4f', '#95d5b2'],
  kake: ['#b5179e', '#f7aef8'],
  sno: ['#adb5bd', '#f8f9fa']
};

/** A picture drawn from its name, as the media route would send it. */
function drawPicture(route: Route) {
  const path = new URL(route.request().url()).searchParams.get('path') ?? '';
  const name = /posts\/([^/.]+)/.exec(path)?.[1] ?? '';
  const [from, to] = COLOURS[name] ?? ['#444', '#888'];
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="300" cy="80" r="34" fill="#fff" fill-opacity="0.5"/></svg>`;
  return route.fulfill({ contentType: 'image/svg+xml', body });
}

const picture = (name: string) => ({
  file_path: `/uploads/posts/${name}.webp`,
  thumbnail_path: `/uploads/posts/${name}_thumb.webp`
});

const CONFIG = {
  display_mode: 'slideshow',
  slide_interval: 10,
  show_body: true,
  show_contact_name: true,
  show_reactions: true,
  show_comments: true,
  show_date: true,
  max_posts: 3,
  feed_layout: 'horizontal',
  multi_image: 'rotate',
  image_fit: 'cover'
};

const POSTS = [
  {
    body: 'Første tur på ski med @[p-ella:Ella] i år!',
    post_date: '2026-12-01T10:00:00.000Z',
    contact_names: ['Ella'],
    author_name: 'Kari',
    images: [picture('ski'), picture('sno')],
    reactions: 4,
    comments: [{ body: 'Så flinke!', author: 'Leif' }]
  },
  {
    body: 'Hyttekos',
    post_date: '2026-11-20T10:00:00.000Z',
    contact_names: ['Ella', 'Ola'],
    author_name: 'Ola',
    images: [picture('hytte'), picture('fjord'), picture('kake')],
    reactions: 0,
    comments: []
  },
  {
    body: 'Ella har lært å sykle uten støttehjul. Hun syklet helt til butikken og tilbake.',
    post_date: '2026-11-10T10:00:00.000Z',
    contact_names: ['Ella'],
    author_name: 'Kari',
    images: [],
    reactions: 2,
    comments: []
  },
  {
    body: 'Bursdagskake',
    post_date: '2026-10-02T10:00:00.000Z',
    contact_names: ['Ola'],
    author_name: 'Kari',
    images: [picture('kake')],
    reactions: 1,
    comments: []
  }
];

/** The feed and pictures by token; `tok-off` is a screen that is turned off. */
async function fakeFeed(page: Page, config: Record<string, unknown>) {
  const asked: string[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url());
      asked.push(url.pathname);
      if (url.pathname.startsWith('/api/signage/media/')) return drawPicture(route);
      if (url.pathname === '/api/signage/feed/tok-off') {
        return route.fulfill({ status: 404, json: { error: 'Screen not found or inactive' } });
      }
      if (url.pathname.startsWith('/api/signage/feed/')) {
        return route.fulfill({ json: { config: { ...CONFIG, ...config }, posts: POSTS } });
      }
      return route.fallback();
    }
  );
  return asked;
}

test.describe('the TV screen', () => {
  test.use({ signedIn: false });

  test('shows one picture at a time, fading to the next, without the app or a login', async ({
    page
  }) => {
    await page.clock.install({ time: new Date('2026-12-05T12:00:00+01:00') });
    const asked = await fakeFeed(page, {});
    await page.setViewportSize(TV);
    await page.goto('/v2/signage/tok-stua');

    const active = page.locator('.slide.active');
    await expect(active).toContainText('Første tur på ski med Ella i år!');
    await expect(active).toContainText('Ella · Publisert av Kari');
    await expect(active).toContainText('Leif');
    await expect(active).toContainText('❤ 4');
    await expect(active).toContainText('1. des. 2026');
    if (await page.evaluate(() => document.fullscreenEnabled)) {
      await expect(page.getByRole('button', { name: 'Fullskjerm' })).toBeVisible();
    }
    // No frame, no sign-in notice, and nothing asked about the user
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.getByText('Logg inn')).toHaveCount(0);
    expect(asked.filter((p) => !p.startsWith('/api/signage/'))).toEqual([]);
    await page.clock.runFor(1500);
    await expect(page).toHaveScreenshot('signage-slideshow.png');

    // «Bytt mellom bilder»: the second picture of the post is the next slide
    await page.clock.runFor(10_000);
    await expect(page.locator('.slide.active img')).toHaveAttribute('src', /sno/);
    await page.clock.runFor(10_000);
    await expect(page.locator('.slide.active')).toContainText('Hyttekos');
    await expect(page.locator('.slide.active')).toContainText('Ella, Ola · Publisert av Ola');
  });

  test('shows a feed of cards and swaps one at a time', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-05T12:00:00+01:00') });
    await fakeFeed(page, { display_mode: 'feed', multi_image: 'collage' });
    await page.setViewportSize(TV);
    await page.goto('/v2/signage/tok-stua');

    const cards = page.locator('.cards > *');
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(1).locator('img')).toHaveCount(3);
    await expect(cards.nth(2)).toContainText('Ella har lært å sykle');
    await page.clock.runFor(1500);
    await expect(page).toHaveScreenshot('signage-feed.png');

    // The first card makes way for the post that was not showing
    await page.clock.runFor(10_000);
    await expect(cards.nth(0)).toContainText('Bursdagskake');
    await expect(cards.nth(1)).toContainText('Hyttekos');
  });

  test('says so when the screen is turned off', async ({ page }) => {
    await fakeFeed(page, {});
    await page.setViewportSize(TV);
    await page.goto('/v2/signage/tok-off');
    await expect(page.getByRole('alert')).toHaveText(
      'Skjermen finnes ikke, eller den er slått av.'
    );
  });
});
