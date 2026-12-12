// Grupper, a group's page (draft 07) and Kart, with the API faked (./groups.ts) and plain map
// tiles (fixtures.ts): pictures at phone and desktop width, search and follow on the list,
// families, birthdays and the note on a class, the group's own dates, the class's Tidslinje
// and a post written to it, a name opening the quick view, a workplace opening on «Personer», a
// change from another device arriving live, and the map opening a person.
import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { ADDRESS_MAP, CLASS_PAGE, GROUP_DIRECTORY, WORK_PAGE, type FakeDate } from './groups.ts';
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
  /** Writes to the groups' own dates, in order. */
  const dateWrites: { method: string; id: number | null; body: unknown }[] = [];
  let nextDate = 100;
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
      const method = route.request().method();
      const newDate = /^\/api\/companies\/([^/]+)\/dates$/.exec(url.pathname);
      if (method === 'POST' && newDate) {
        const body = route.request().postDataJSON() as Omit<FakeDate, 'id' | 'group'>;
        const id = ++nextDate;
        dateWrites.push({ method, id: null, body });
        addDate(newDate[1] ?? '', { id, group: null, ...body });
        return route.fulfill({ status: 201, json: { id } });
      }
      const oneDate = /^\/api\/companies\/dates\/(\d+)$/.exec(url.pathname);
      if (oneDate) {
        const id = Number(oneDate[1]);
        const body =
          method === 'PUT' ? (route.request().postDataJSON() as Partial<FakeDate>) : null;
        dateWrites.push({ method, id, body });
        for (const one of Object.values(pages)) {
          const at = one.dates.findIndex((d) => d.id === id);
          if (at < 0) continue;
          const [old] = one.dates.splice(at, 1);
          if (old && body) addDate(one.group.uuid, { ...old, ...body });
        }
        return route.fulfill({ status: 204 });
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

  /** A date added on the server (from this page or another device), kept by day and time. */
  function addDate(uuid: string, date: FakeDate) {
    const dates = pages[uuid]?.dates;
    if (!dates) return;
    dates.push(date);
    dates.sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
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

  return { puts, dateWrites, change, addDate, push };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const [device, width] of WIDTHS) {
  test(`group list at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/groups');
    await expect(page.getByRole('link', { name: 'Byåsen J2018' })).toBeVisible();
    await expect(page).toHaveScreenshot(`groups-${device}-light.png`);
  });

  test(`a class at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/groups/g-class');
    await expect(page.getByRole('heading', { level: 1, name: '3B' })).toBeVisible();
    await expect(page).toHaveScreenshot(`group-class-${device}-light.png`, { fullPage: true });
  });

  test(`a class's Tidslinje at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/groups/g-class?tab=timeline');
    await expect(page.locator('[data-post]')).toHaveCount(3);
    await expect(page.getByText('Luciakostymene er klare.', { exact: false })).toBeVisible();
    await loadPhotos(page);
    await expect(page).toHaveScreenshot(`group-timeline-${device}-light.png`);
  });

  test(`the map at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/map');
    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
    // The panel is closed until a pin is picked or someone searches
    await expect(page.locator('aside[aria-label]')).toHaveCount(0);
    await expect(page).toHaveScreenshot(`map-page-${device}-light.png`);
  });
}

test('the group list: search, yours, and follow with undo', async ({ page }) => {
  const api = await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/groups');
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
  await page.goto('/groups/g-class');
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

  await page.getByRole('searchbox', { name: 'Søk etter barn eller forelder' }).fill('marte');
  await expect(families).toHaveCount(1);
  await expect(families.first()).toContainText('Sofie Haugen');
  await page.getByRole('searchbox', { name: 'Søk etter barn eller forelder' }).fill('');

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
  await page.goto('/groups/g-class');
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

test('a name on a group page opens the quick view, and the group stays open', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/groups/g-class');
  const peek = page.getByRole('region', { name: /^Hurtigvisning/ });

  // A parent in a family: the peek opens, the name is marked, Escape closes and gives focus back.
  const ola = page.locator('[data-family="p-ella"]').getByRole('link', { name: /Ola Nordby/ });
  await ola.click();
  await expect(peek.getByRole('heading', { level: 2, name: 'Ola Nordby' })).toBeVisible();
  await expect(page).toHaveURL(/\/groups\/g-class$/);
  await expect(ola).toHaveClass(/peeked/);
  await page.keyboard.press('Escape');
  await expect(peek).toBeHidden();
  await expect(ola).toBeFocused();
  await expect(ola).not.toHaveClass(/peeked/);

  // A birthday under «Kommer»
  const coming = page.locator('section', { has: page.getByRole('heading', { name: 'Kommer' }) });
  await coming.getByRole('link', { name: /Emil fyller 8/ }).click();
  await expect(peek.getByRole('heading', { level: 2, name: /^Emil/ })).toBeVisible();
  await peek.getByRole('button', { name: 'Lukk' }).click();

  // A member under «Personer», and «Åpne siden» from the peek
  await page.getByRole('link', { name: /Personer\s*18/ }).click();
  await page.getByRole('link', { name: 'Ella Nordby', exact: true }).click();
  await expect(peek.getByRole('heading', { level: 2, name: 'Ella Nordby' })).toBeVisible();
  await peek.getByRole('link', { name: 'Åpne siden' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ella Nordby' })).toBeVisible();
  await expect(peek).toBeHidden();
});

test('a change on another device shows at once', async ({ page }) => {
  const api = await fakeGroups(page);
  await page.goto('/groups/g-class');
  await expect(page.getByRole('button', { name: 'Følg', exact: true })).toBeVisible();
  api.change('g-class', { is_followed: true, notes: 'Juleavslutning 17. desember.' });
  await api.push([['contacts'], ['companies']]);
  await expect(page.getByRole('button', { name: 'Følger' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByText('Juleavslutning 17. desember.')).toBeVisible();
});

test('a group’s own dates: under «Kommer» and in «Hendelser», added, changed and removed', async ({
  page
}) => {
  const api = await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/groups/g-class');

  // Juleavslutning comes with the birthdays, as in draft 07: the day, the time and the note.
  const coming = page.locator('section', { has: page.getByRole('heading', { name: 'Kommer' }) });
  await expect(coming.getByRole('button', { name: /Juleavslutning/ })).toContainText(
    'Kl. 17:00 · I gymsalen · ta med kake'
  );

  // «Hendelser» has the year ahead, and the parents' meeting that has been.
  await page.getByRole('link', { name: /Hendelser/ }).click();
  const events = page.locator('section', {
    has: page.getByRole('heading', { name: 'Hendelser' })
  });
  await expect(events.getByRole('button', { name: /Juleavslutning/ })).toBeVisible();
  await expect(events.getByRole('link', { name: /Ella fyller 9/ })).toBeVisible();
  // The school's date, marked with the school and changed on its page.
  await expect(events.getByRole('link', { name: /Vinterkonsert · Lilleby skole/ })).toHaveAttribute(
    'href',
    '/groups/g-school?tab=events'
  );
  const earlier = page.locator('section', {
    has: page.getByRole('heading', { name: 'Tidligere' })
  });
  await expect(earlier.getByRole('button', { name: /Foreldremøte/ })).toContainText(
    'Kl. 18:00 · I klasserommet'
  );

  // A new one needs what and when.
  await events.getByRole('button', { name: 'Legg til dato' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny dato' });
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet.getByText('Skriv hva som skjer')).toBeVisible();
  await expect(sheet.getByText('Velg en dato')).toBeVisible();
  await sheet.getByLabel('Hva', { exact: true }).fill('Nissefest');
  await sheet.getByLabel('Dato', { exact: true }).fill('2026-12-12');
  await sheet.getByLabel(/^Klokkeslett/).fill('18:00');
  await sheet.getByLabel(/^Hvor, eller hva/).fill('Ta med nisselue');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  await expect(coming.getByRole('button', { name: /Nissefest/ })).toContainText(
    'Kl. 18:00 · Ta med nisselue'
  );

  // Changed: a row opens it.
  await events.getByRole('button', { name: /Juleavslutning/ }).click();
  const edit = page.getByRole('dialog', { name: 'Endre dato' });
  await expect(edit.getByLabel('Hva', { exact: true })).toHaveValue('Juleavslutning');
  await edit.getByLabel(/^Klokkeslett/).fill('17:30');
  await edit.getByRole('button', { name: 'Lagre' }).click();
  await expect(edit).toBeHidden();
  await expect(events.getByRole('button', { name: /Juleavslutning/ })).toContainText('Kl. 17:30');

  // Removed, after asking.
  await events.getByRole('button', { name: /Nissefest/ }).click();
  await edit.getByRole('button', { name: 'Slett datoen' }).click();
  await page
    .getByRole('alertdialog', { name: 'Slette Nissefest?' })
    .getByRole('button', { name: 'Slett' })
    .click();
  await expect(page.getByText('Nissefest er slettet')).toBeVisible();
  await expect(events.getByRole('button', { name: /Nissefest/ })).toHaveCount(0);

  expect(api.dateWrites).toEqual([
    {
      method: 'POST',
      id: null,
      body: { title: 'Nissefest', date: '2026-12-12', time: '18:00', note: 'Ta med nisselue' }
    },
    {
      method: 'PUT',
      id: 2,
      body: {
        title: 'Juleavslutning',
        date: '2026-12-17',
        time: '17:30',
        note: 'I gymsalen · ta med kake'
      }
    },
    { method: 'DELETE', id: 101, body: null }
  ]);

  // One added on another device shows at once.
  api.addDate('g-class', {
    id: 200,
    title: 'Dugnad',
    date: '2026-12-08',
    time: null,
    note: null,
    group: null
  });
  await api.push([['contacts'], ['companies']]);
  await expect(coming.getByRole('button', { name: /Dugnad/ })).toContainText('Om 3 dager');
});

test('a workplace opens on its people, and the note can be written', async ({ page }) => {
  const api = await fakeGroups(page);
  await page.goto('/groups/g-work');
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

test('the map: a pin opens who lives there, and a name opens the quick view', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/map?q=lillebyveien');
  const pin = page.getByRole('button', { name: /^Lillebyveien 4, 7036 Trondheim/ });
  await pin.click();
  await expect(page).toHaveURL(/at=a3/);
  const panel = page.getByRole('complementary', { name: 'Marte og Sofie Haugen' });
  await expect(
    panel.getByRole('heading', { name: 'Lillebyveien 4, 7036 Trondheim' })
  ).toBeVisible();
  await panel.getByRole('link', { name: /Marte Haugen/ }).click();
  const peek = page.getByRole('region', { name: 'Hurtigvisning av Marte Haugen' });
  await peek.getByRole('link', { name: 'Åpne siden' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Marte Haugen' })).toBeVisible();
});

test('on a phone the pins and the credit stay above the folded panel', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/map?q=a');
  const panel = page.locator('aside[aria-label]');
  await expect(panel).toBeVisible();
  const pins = page.getByRole('region', { name: 'Kart' }).locator('.leaflet-marker-icon');
  await expect(pins.first()).toBeVisible();
  // The fit is animated: wait until the lowest pin has settled above the panel
  await expect
    .poll(async () => {
      const top = (await panel.boundingBox())?.y ?? 0;
      const bottoms = await pins.evaluateAll((all) =>
        all.map((el) => el.getBoundingClientRect().bottom)
      );
      return Math.max(...bottoms) <= top;
    })
    .toBe(true);
  const credit = await page.locator('.leaflet-control-attribution').boundingBox();
  const top = (await panel.boundingBox())?.y ?? 0;
  expect((credit?.y ?? 0) + (credit?.height ?? 0)).toBeLessThanOrEqual(top);
});

test('the map: Nære leaves out people who are not close', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/map');
  await expect(page.getByText('8 personer på 7 steder')).toBeVisible();
  await page.getByRole('link', { name: 'Nære' }).click();
  await expect(page).toHaveURL(/show=close/);
  // You, Ola and Ella; Mona (followed); Leif (family); the team you follow and Ella's school.
  await expect(page.getByText('5 personer på 5 steder')).toBeVisible();
});

test('the map keeps your view when layers, Nære or the search change', async ({ page }) => {
  await fakeGroups(page);
  // Last time, the map was on Trondheim
  await page.addInitScript(() =>
    localStorage.setItem('way2-map:map', JSON.stringify({ lat: 63.43, lng: 10.41, zoom: 13 }))
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/map');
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
  // Each layer is a toggle in the toolbar (05cf69c)
  const groups = page
    .getByRole('group', { name: 'Vis på kartet' })
    .getByRole('button', { name: 'Grupper' });
  await expect(groups).toHaveAttribute('aria-pressed', 'true');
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

for (const [device, width] of WIDTHS) {
  test(`a photo on the map at ${device} width`, async ({ page }) => {
    await fakeGroups(page);
    await page.setViewportSize({ width, height: 800 });
    // The walk on Ladestien (photo 500)
    await page.goto('/map?at=p500');
    const panel = page.getByRole('complementary', { name: '5. desember 2020' });
    await expect(panel.getByRole('button', { name: 'Åpne innlegget' })).toBeVisible();
    await expect(page.locator('.leaflet-marker-icon img').first()).toBeVisible();
    await expect(page).toHaveScreenshot(`map-photo-${device}-light.png`);
  });
}

test('the map: a photo pin opens the photo, and the photo opens its post', async ({ page }) => {
  await fakeGroups(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/map?q=ladestien');
  const map = page.getByRole('region', { name: 'Kart' });
  await map.getByRole('button', { name: 'Bilde fra 5. desember 2020', exact: true }).click();
  await expect(page).toHaveURL(/at=p500/);
  const panel = page.getByRole('complementary', { name: '5. desember 2020' });
  await expect(panel.getByText('Tur langs Ladestien i sludd.')).toBeVisible();
  // The photo opens large in the image viewer, not in a new tab (b1cd0b1)
  await panel.getByRole('button', { name: 'Åpne bildet' }).click();
  const viewer = page.getByRole('dialog', { name: 'Bilde' });
  // The address as stored: the login goes in the media cookie, never in ?token= (docs/security-auth.md)
  await expect(viewer.locator('img')).toHaveAttribute('src', '/uploads/posts/fjord-0.jpg');
  await viewer.getByRole('button', { name: 'Lukk' }).click();
  await expect(viewer).toBeHidden();
  await panel.getByRole('button', { name: 'Åpne innlegget' }).click();
  const sheet = page.getByRole('dialog', { name: '5. desember 2020' });
  await expect(sheet.locator('[data-post="m-fjord"]')).toContainText('Tur langs Ladestien');
});

test('the map: photos on one spot open as a list, follow Nære and can be hidden', async ({
  page
}) => {
  await fakeGroups(page);
  // Last time, the map was close in on the cabin, where three snow photos were taken
  await page.addInitScript(() =>
    localStorage.setItem('way2-map:map', JSON.stringify({ lat: 62.597, lng: 9.699, zoom: 17 }))
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/map');
  const side = page.locator('.summary');
  await expect(side.getByText('8 personer på 7 steder · 5 bilder')).toBeVisible();

  // Zooming in cannot split them, so the pile lists them
  await page
    .getByRole('region', { name: 'Kart' })
    .getByRole('button', { name: '3 bilder' })
    .click();
  const here = page.getByRole('complementary', { name: '3 på samme sted' });
  const snow = here.getByRole('button', {
    name: 'Bilde fra 4. desember 2026: Ella og Ola · Hytta, Oppdal'
  });
  await expect(snow).toHaveCount(3);
  await snow.first().click();
  await expect(page).toHaveURL(/at=p400/);
  await expect(page.getByRole('complementary', { name: '4. desember 2026' })).toBeVisible();
  await page.getByRole('complementary').getByRole('button', { name: 'Lukk' }).click();

  // Nære leaves out the photo about Marte; the layer can be turned off
  await page.getByRole('link', { name: 'Nære' }).click();
  await expect(side.getByText('5 personer på 5 steder · 4 bilder')).toBeVisible();
  await page
    .getByRole('group', { name: 'Vis på kartet' })
    .getByRole('button', { name: 'Bilder' })
    .click();
  await expect(page).toHaveURL(/hide=photos/);
  await expect(side.getByText('5 personer på 5 steder', { exact: true })).toBeVisible();
  await expect(page.locator('.leaflet-marker-icon img')).toHaveCount(0);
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
  await page.goto('/contacts/p-ella');
  const mini = page.getByRole('link', { name: 'Vis på kartet' });
  await expect(mini).toHaveAttribute('href', '/map?at=a1');
  await mini.click();
  await expect(page.getByRole('heading', { name: 'Fjordgata 12, 7010 Trondheim' })).toBeVisible();
});
