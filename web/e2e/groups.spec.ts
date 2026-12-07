// Grupper, a group's page (draft 07) and Kart, with the API faked (./groups.ts) and plain map
// tiles (fixtures.ts): pictures at phone and desktop width, search and follow on the list,
// families, birthdays and the note on a class, the class's Tidslinje and a post written to it,
// a workplace opening on «Personer», a change from another device arriving live, and the map
// opening a person.
import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { ADDRESS_MAP, CLASS_PAGE, GROUP_DIRECTORY, WORK_PAGE } from './groups.ts';
import { PROFILES } from './profiles.ts';

const WIDTHS = [
  ['phone', 390],
  ['desktop', 1440]
] as const;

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

/** Answers the group and map routes; follows and notes are kept for the test. */
async function fakeGroups(page: Page) {
  const directory = structuredClone(GROUP_DIRECTORY);
  const pages: Record<string, typeof CLASS_PAGE | typeof WORK_PAGE> = {
    'g-class': structuredClone(CLASS_PAGE),
    'g-work': structuredClone(WORK_PAGE)
  };
  const puts: { uuid: string; body: Record<string, unknown> }[] = [];
  let stream: Route | null = null;

  await page.route(
    (url) => url.pathname === '/api/events',
    // Held open until the test sends a change, as the server does.
    (route) => {
      stream = route;
    }
  );
  await page.route(
    (url) => url.pathname.startsWith('/api/companies') || url.pathname === '/api/addresses/map',
    async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/addresses/map') return route.fulfill({ json: ADDRESS_MAP });
      if (url.pathname === '/api/companies/directory') return route.fulfill({ json: directory });
      const one = /^\/api\/companies\/([^/]+)\/page$/.exec(url.pathname);
      if (one) {
        const found = pages[one[1] ?? ''];
        return found
          ? route.fulfill({ json: found })
          : route.fulfill({ status: 404, json: { error: 'Company not found', code: 'not_found' } });
      }
      const put = /^\/api\/companies\/([^/]+)$/.exec(url.pathname);
      if (route.request().method() === 'PUT' && put) {
        const uuid = put[1] ?? '';
        const body = route.request().postDataJSON() as Record<string, unknown>;
        puts.push({ uuid, body });
        change(uuid, body);
        return route.fulfill({ json: { message: 'Company updated' } });
      }
      return route.fallback();
    }
  );

  /** A change on the server (from this page or another device). */
  function change(uuid: string, body: Record<string, unknown>) {
    const followed = body.is_followed;
    if (typeof followed === 'boolean') {
      const summary = directory.groups.find((g) => g.uuid === uuid);
      if (summary) summary.is_followed = followed;
    }
    const group = pages[uuid]?.group;
    if (group) Object.assign(group, body);
  }

  /** Another device changed something: the server says which queries to fetch again. */
  async function push(keys: string[][]) {
    await expect.poll(() => stream !== null).toBe(true);
    const open = stream;
    stream = null;
    await open?.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: `data: ${JSON.stringify({ type: 'group.changed', keys })}\n\n`
    });
  }

  return { puts, change, push };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const [device, width] of WIDTHS) {
  test(`group list at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/v2/groups');
    await expect(page.getByRole('link', { name: 'Byåsen J2018' })).toBeVisible();
    await expect(page).toHaveScreenshot(`groups-${device}-light.png`);
  });

  test(`a class at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/v2/groups/g-class');
    await expect(page.getByRole('heading', { level: 1, name: '3B' })).toBeVisible();
    await expect(page).toHaveScreenshot(`group-class-${device}-light.png`, { fullPage: true });
  });

  test(`a class's Tidslinje at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/v2/groups/g-class?tab=timeline');
    await expect(page.locator('[data-post]')).toHaveCount(3);
    await expect(page.getByText('Luciakostymene er klare.', { exact: false })).toBeVisible();
    await loadPhotos(page);
    await expect(page).toHaveScreenshot(`group-timeline-${device}-light.png`);
  });

  test(`the map at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/v2/map');
    await expect(page.getByRole('complementary').getByText('8 personer på 7 steder')).toBeVisible();
    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
    await expect(page).toHaveScreenshot(`map-page-${device}-light.png`);
  });
}

test('the group list: search, yours, and follow with undo', async ({ page }) => {
  const api = await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/groups');
  const list = page.getByRole('list', { name: 'Grupper' });
  await expect(list.getByRole('listitem')).toHaveCount(5);
  await expect(list).toContainText('Ella går her');
  await expect(list).toContainText('Du jobber her');
  await expect(list).toContainText('Lilleby skole · Klasse · 9 medlemmer');

  await page.getByRole('searchbox', { name: 'Søk etter gruppe' }).fill('lilleby');
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(page).toHaveURL(/\?q=lilleby/);
  await page.getByRole('searchbox', { name: 'Søk etter gruppe' }).fill('');
  await expect(page).not.toHaveURL(/q=/);
  await page.getByRole('link', { name: /^Dine/ }).click();
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await page.getByRole('link', { name: /^Alle/ }).click();

  const star = page.getByRole('button', { name: 'Følg Bokklubben' });
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Du følger Bokklubben')).toBeVisible();
  expect(api.puts).toContainEqual({ uuid: 'g-book', body: { is_followed: true } });
  await page.getByRole('button', { name: 'Angre' }).click();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
});

test('a class: families with yours first, birthdays coming up, the note and follow', async ({
  page
}) => {
  const api = await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/groups/g-class');
  await expect(page.getByText('Klasse · Ella går her · Fra august 2024')).toBeVisible();
  await expect(page.getByRole('link', { name: /Familier\s*7/ })).toHaveAttribute(
    'aria-current',
    'page'
  );

  // Ella's family first, with you as «Deg»; Vilde has one parent and a way to add one more.
  const families = page.locator('[data-family]');
  await expect(families).toHaveCount(7);
  await expect(families.first()).toContainText('Ella Nordby');
  await expect(families.first()).toContainText('Deg');
  await expect(families.first()).toContainText('Ola Nordby');
  const vilde = page.locator('[data-family="p-vilde"]');
  await expect(vilde).toContainText('Klassekontakt');
  await expect(vilde.getByRole('button', { name: 'Legg til forelder' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Andre i gruppen' })).toBeVisible();
  await expect(page.getByText('Kontaktlærer')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Finn barn eller forelder' }).fill('marte');
  await expect(families).toHaveCount(1);
  await expect(families.first()).toContainText('Sofie Haugen');
  await page.getByRole('searchbox', { name: 'Finn barn eller forelder' }).fill('');

  // Kommer: the children's birthdays, soonest first.
  const coming = page.locator('section', { has: page.getByRole('heading', { name: 'Kommer' }) });
  await expect(coming.getByRole('link').first()).toContainText('Emil fyller 8');
  await expect(coming.getByRole('link').nth(1)).toContainText('Noah fyller 8');
  await expect(coming).toContainText('Om 12 dager');
  await expect(page.getByText('Sofie tåler ikke egg')).toBeVisible();

  const follow = page.getByRole('button', { name: 'Følg', exact: true });
  await follow.click();
  await expect(page.getByRole('button', { name: 'Følger' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(api.puts).toContainEqual({ uuid: 'g-class', body: { is_followed: true } });

  await page.getByRole('link', { name: /Hendelser/ }).click();
  await expect(page).toHaveURL(/tab=events/);
  await expect(page.getByRole('link', { name: /Ella fyller 9/ })).toBeVisible();
});

test('a class: its Tidslinje, and a post written to the class', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/groups/g-class');
  await page.getByRole('link', { name: /Tidslinje\s*3/ }).click();
  await expect(page).toHaveURL(/tab=timeline/);
  const posts = page.locator('[data-post]');
  await expect(posts).toHaveCount(3);
  // Newest first, and no «i 3B» on each post: this is 3B
  await expect(posts.first()).toHaveAttribute('data-post', 't-hall');
  await expect(posts.getByRole('link', { name: '3B', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Innlegg', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  await expect(sheet.getByText('Kari Nordby til 3B')).toBeVisible();
  const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
  await expect(text).toHaveAttribute('placeholder', /^Hva skjer i 3B\?/);
  await text.fill('Husk refleksvest på turen fredag.');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/posts'));
  await sheet.getByRole('button', { name: 'Del' }).click();
  expect((await sent).postDataJSON()).toMatchObject({
    body: 'Husk refleksvest på turen fredag.',
    company_uuid: 'g-class',
    visibility: 'shared'
  });
  await expect(sheet).toBeHidden();
  await expect(posts).toHaveCount(4);
  await expect(posts.first()).toContainText('Husk refleksvest på turen fredag.');
});

test('a change on another device shows at once', async ({ page }) => {
  const api = await fakeGroups(page);
  await page.goto('/v2/groups/g-class');
  await expect(page.getByRole('button', { name: 'Følg', exact: true })).toBeVisible();
  api.change('g-class', { is_followed: true, notes: 'Juleavslutning 17. desember.' });
  await api.push([['contacts'], ['companies']]);
  await expect(page.getByRole('button', { name: 'Følger' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByText('Juleavslutning 17. desember.')).toBeVisible();
});

test('a workplace opens on its people, and the note can be written', async ({ page }) => {
  const api = await fakeGroups(page);
  await page.goto('/v2/groups/g-work');
  await expect(page.getByText('Bedrift · Du jobber her')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Familier' })).toHaveCount(0);
  const people = page.getByRole('list', { name: 'Personer' });
  await expect(people.getByRole('listitem')).toHaveCount(2);
  await expect(people).toContainText('Prosjektleder');
  await expect(people.getByRole('listitem').first()).toContainText('Deg');

  await page.getByRole('button', { name: 'Skriv et notat' }).click();
  const sheet = page.getByRole('dialog', { name: 'Notat for Fosen IKT' });
  await sheet.getByRole('textbox').fill('Julebord 12. desember');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(api.puts).toContainEqual({ uuid: 'g-work', body: { notes: 'Julebord 12. desember' } });
  await expect(page.getByText('Julebord 12. desember')).toBeVisible();
});

test('the map: a pin opens who lives there, and a name opens the person', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/map?q=lillebyveien');
  const pin = page.getByRole('button', { name: /^Lillebyveien 4, 7036 Trondheim/ });
  await pin.click();
  await expect(page).toHaveURL(/at=a3/);
  const panel = page.getByRole('complementary', { name: 'Marte og Sofie Haugen' });
  await expect(
    panel.getByRole('heading', { name: 'Lillebyveien 4, 7036 Trondheim' })
  ).toBeVisible();
  await panel.getByRole('link', { name: /Marte Haugen/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Marte Haugen' })).toBeVisible();
});

test('the map: Nære leaves out people who are not close', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/map');
  await expect(page.getByRole('complementary').getByText('8 personer på 7 steder')).toBeVisible();
  await page.getByRole('link', { name: 'Nære' }).click();
  await expect(page).toHaveURL(/show=close/);
  // You, Ola and Ella; Mona (followed); Leif (family); the team you follow and Ella's school.
  await expect(page.getByRole('complementary').getByText('5 personer på 5 steder')).toBeVisible();
});

test('the map keeps your view when layers, Nære or the search change', async ({ page }) => {
  await fakeGroups(page);
  // Last time, the map was on Trondheim
  await page.addInitScript(() =>
    localStorage.setItem('way2-map:map', JSON.stringify({ lat: 63.43, lng: 10.41, zoom: 13 }))
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/map');
  const view = async () =>
    JSON.parse((await page.evaluate(() => localStorage.getItem('way2-map:map'))) ?? 'null') as {
      lat: number;
      lng: number;
      zoom: number;
    };
  await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
  await page.getByRole('button', { name: 'Zoom inn', exact: true }).click();
  await expect.poll(async () => (await view()).zoom).toBe(14);
  const zoomed = await view();
  /** Gives a fit time to happen (the map animates for 250 ms), then checks that none did. */
  const stays = async () => {
    await page.waitForTimeout(600);
    const now = await view();
    expect(now.zoom).toBe(zoomed.zoom);
    expect(now.lat).toBeCloseTo(zoomed.lat, 4);
    expect(now.lng).toBeCloseTo(zoomed.lng, 4);
  };

  const school = page
    .getByRole('region', { name: 'Kart' })
    .getByRole('button', { name: /^Lilleby skole/ });
  await expect(school).toHaveCount(1);
  await page.getByRole('button', { name: 'Vis på kartet' }).click();
  const groups = page.getByRole('menuitemcheckbox', { name: 'Grupper' });
  await expect(groups).toHaveAttribute('aria-checked', 'true');
  await groups.click();
  await expect(page).toHaveURL(/hide=groups/);
  await expect(school).toHaveCount(0);
  await stays();

  await page.getByRole('link', { name: 'Nære' }).click();
  await expect(page).toHaveURL(/show=close/);
  await stays();

  // A search that finds something in view leaves the map where it is …
  const search = page.getByRole('searchbox', { name: 'Søk etter person eller sted' });
  await search.fill('fjordgata');
  await expect(page).toHaveURL(/q=fjordgata/);
  await stays();
  // … and one that finds only what is out of view brings it in (the cabin in Oppdal)
  await search.fill('hyttestien');
  await expect(page).toHaveURL(/q=hyttestien/);
  await expect.poll(async () => (await view()).lat).toBeLessThan(63);
});

test('the person page shows a small map of the home, which opens Kart', async ({ page }) => {
  await fakeGroups(page);
  const ella = structuredClone(PROFILES['p-ella']);
  const [home] = (ella?.addresses ?? []) as Record<string, unknown>[];
  if (home) Object.assign(home, { latitude: '63.4339000', longitude: '10.4017000' });
  await page.route(
    (url) => url.pathname === '/api/contacts/p-ella/profile',
    (route) => route.fulfill({ json: ella })
  );
  await page.goto('/v2/contacts/p-ella');
  const mini = page.getByRole('link', { name: 'Vis på kartet' });
  await expect(mini).toHaveAttribute('href', '/v2/map?at=a1');
  await mini.click();
  await expect(page.getByRole('heading', { name: 'Fjordgata 12, 7010 Trondheim' })).toBeVisible();
});
