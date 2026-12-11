// Opprydding under Innstillinger (admins), with v1's clean-up routes faked: pictures at phone
// and desktop width and of the merge sheet; for merges, that nothing is sent before the
// question that says what will change is answered, and what is sent after; «Ja» and «Snu»
// happen at once, with «Angre» in the toast, and a family suggestion can be seen in the tree
// first. «Like innlegg» opens the copies side by side, with their photos, before merging. A
// member sees none of it.
import type { Page } from '@playwright/test';
import { ME, test, expect } from './fixtures.ts';

const WIDTHS = [
  ['phone', 390],
  ['desktop', 1440]
] as const;

type Sent = { method: string; path: string; query: string; body: unknown };

const person = (
  uuid: string,
  first_name: string,
  last_name: string | null,
  birth_year: number | null = null
) => ({
  uuid,
  first_name,
  last_name,
  avatar: null,
  birth_year
});

const KARI_N = person('p-kari-n', 'Kari N.', 'Nordby', 1980);
const KARI = person('p-kari', 'Kari', 'Nordby', 1980);
const JON = person('p-jon', 'Jon', 'Berg');
const JONATHAN = person('p-jonathan', 'Jonathan', 'Berg');
const MOR = person('p-mor', 'Mor', 'Lie', 1950);
const SONJA = person('p-sonja', 'Sonja', 'Lie', 1980);
const BARN = person('p-barn', 'Barn', 'Lie', 1990);
const plain = (p: ReturnType<typeof person>) => ({
  uuid: p.uuid,
  first_name: p.first_name,
  last_name: p.last_name,
  avatar: p.avatar
});

/** b is a's type (as stored), for the family graph. */
let relId = 500;
const rel = (a: string, type: string, b: string) => ({
  id: ++relId,
  a,
  b,
  type,
  category: 'family',
  ended: false
});
const node = (p: ReturnType<typeof person>, birth_year = p.birth_year) => ({
  ...plain(p),
  birth_year,
  deceased: false,
  death_year: null
});
const FAR = person('p-far', 'Far', 'Lie', 1948);
const OLA = person('p-ola-vik', 'Ola', 'Vik', 1972);
const EVA = person('p-eva', 'Eva', 'Vik', 1945);
const LISE = person('p-lise', 'Lise', 'Lie', 2004);

/**
 * The family around «Mor is Sonja's grandparent, via Barn»: Mor and Far are Barn's parents,
 * Barn and Ola Sonja's and Lise's, and Eva is Ola's mother.
 */
const FAMILY_GRAPH = {
  self_uuid: null,
  people: [
    node(MOR),
    node(FAR),
    node(BARN, 1975),
    node(OLA),
    node(EVA),
    node(SONJA, 2001),
    node(LISE)
  ],
  relationships: [
    rel(MOR.uuid, 'spouse', FAR.uuid),
    rel(BARN.uuid, 'parent', MOR.uuid),
    rel(BARN.uuid, 'parent', FAR.uuid),
    rel(BARN.uuid, 'partner', OLA.uuid),
    rel(OLA.uuid, 'parent', EVA.uuid),
    rel(SONJA.uuid, 'parent', BARN.uuid),
    rel(SONJA.uuid, 'parent', OLA.uuid),
    rel(LISE.uuid, 'parent', BARN.uuid),
    rel(LISE.uuid, 'parent', OLA.uuid)
  ]
};

/** What merging `merge` into `keep` would do: more when Kari goes than when Kari N. goes. */
function report(keep: string, merge: string) {
  const all = [KARI_N, KARI, JON, JONATHAN];
  const byUuid = (uuid: string) => plain(all.find((p) => p.uuid === uuid)!);
  const kariGoes = merge === KARI.uuid;
  return {
    keep: byUuid(keep),
    merge: byUuid(merge),
    counts: kariGoes
      ? [
          { area: 'posts', moved: 5, dropped: 0 },
          { area: 'fields', moved: 1, dropped: 1 },
          { area: 'relationships', moved: 2, dropped: 1 }
        ]
      : [{ area: 'posts', moved: 1, dropped: 0 }],
    between: 0,
    forgotten: 0,
    filled: kariGoes ? ['nickname', 'birth_day'] : [],
    differ: [],
    favorite: kariGoes,
    sensitive: false,
    visibility: null
  };
}

/** v1's clean-up routes, in memory, with what the page sent. */
async function fakeCleanup(page: Page) {
  const sent: Sent[] = [];
  const state = {
    duplicates: [
      {
        contact1: KARI_N,
        contact2: KARI,
        score: 85,
        reasons: ['similar_first_name', 'birth_year', 'phone']
      },
      { contact1: JON, contact2: JONATHAN, score: 50, reasons: ['similar_first_name'] }
    ],
    addresses: [
      {
        street: 'Storgata 1',
        postal_code: '0150',
        city: 'Oslo',
        addresses: [
          {
            id: 1,
            has_coords: false,
            contacts: [
              {
                address_id: 1,
                uuid: 'p-anne',
                first_name: 'Anne',
                last_name: 'Vik',
                moved_out_at: null
              }
            ],
            others: 0
          },
          {
            id: 2,
            has_coords: true,
            contacts: [
              {
                address_id: 2,
                uuid: 'p-bjorn',
                first_name: 'Bjørn',
                last_name: 'Vik',
                moved_out_at: null
              }
            ],
            others: 1
          }
        ]
      }
    ],
    suggestions: [
      {
        contact1: plain(MOR),
        contact2: plain(SONJA),
        suggested_type: 'grandparent',
        reason: 'grandparent',
        type_id: 5,
        via: [plain(BARN)]
      }
    ],
    issues: [
      {
        type: 'age',
        severity: 'high',
        rel_id: 7,
        contact1: MOR,
        contact2: BARN,
        rel_type: 'parent',
        message: 'Parent Barn (1990) is younger than child Mor (1950)',
        reason: 'birth_year',
        suggest_swap: true
      }
    ]
  };

  await page.route(
    (url) =>
      url.pathname.startsWith('/api/contacts/tools/') ||
      url.pathname.startsWith('/api/addresses/') ||
      (url.pathname.startsWith('/api/relationships') &&
        url.pathname !== '/api/relationships/types'),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const body = method === 'GET' ? null : (request.postDataJSON() as unknown);
      sent.push({ method, path: url.pathname, query: url.search, body });
      const path = url.pathname;

      if (path === '/api/contacts/tools/duplicates')
        return route.fulfill({ json: { duplicates: state.duplicates } });
      if (path === '/api/contacts/tools/dismissed-duplicates')
        return route.fulfill({ json: { dismissed: [] } });
      if (path === '/api/contacts/tools/merge-preview') {
        const q = url.searchParams;
        return route.fulfill({ json: report(q.get('keep_uuid')!, q.get('merge_uuid')!) });
      }
      if (path === '/api/contacts/tools/merge') {
        const { keep_uuid, merge_uuid } = body as { keep_uuid: string; merge_uuid: string };
        state.duplicates = state.duplicates.filter(
          (d) => ![d.contact1.uuid, d.contact2.uuid].includes(merge_uuid)
        );
        return route.fulfill({ json: report(keep_uuid, merge_uuid) });
      }
      if (path === '/api/contacts/tools/dismiss-duplicate') {
        const { contact2_uuid } = body as { contact2_uuid: string };
        state.duplicates = state.duplicates.filter((d) => d.contact2.uuid !== contact2_uuid);
        return route.fulfill({ json: { success: true } });
      }
      if (path === '/api/addresses/duplicates') {
        return route.fulfill({
          json: { duplicates: state.addresses, total: state.addresses.length }
        });
      }
      if (path === '/api/addresses/merge') {
        state.addresses = [];
        return route.fulfill({
          json: { message: 'Merged 1 addresses into 2', moved: 1, dropped: 0, removed: 1 }
        });
      }
      if (path === '/api/relationships/suggestions')
        return route.fulfill({ json: { suggestions: state.suggestions } });
      if (path === '/api/relationships/graph') return route.fulfill({ json: FAMILY_GRAPH });
      if (path === '/api/relationships/suggestions/dismissed')
        return route.fulfill({ json: { dismissed: [] } });
      if (path === '/api/relationships' && method === 'POST') {
        state.suggestions = [];
        return route.fulfill({ status: 201, json: { message: 'Relationship created', id: 42 } });
      }
      if (path === '/api/relationships/consistency')
        return route.fulfill({ json: { issues: state.issues } });
      if (path === '/api/relationships/7') {
        state.issues = [];
        return route.fulfill({ json: { message: 'ok' } });
      }
      return route.fallback();
    }
  );
  return { sent, writes: () => sent.filter((s) => s.method !== 'GET') };
}

const ELLA = { uuid: 'p-ella', first_name: 'Ella', last_name: 'Nordby', avatar: null };
const JONAS = { uuid: 'p-jonas', first_name: 'Jonas', last_name: 'Nordby', avatar: null };
const SKI =
  'Første skidag i Bymarka! Ella sto hele bakken ned uten å falle, og Jonas fikk sin første tur i heisen.';

/** A photo drawn by the fake /uploads route (./posts.ts): the name picks the colours. */
const file = (id: number, name: string, same: boolean, moves = false) => ({
  id,
  file_path: `/uploads/posts/${name}.jpg`,
  medium_path: null,
  thumbnail_path: `/uploads/posts/${name}-thumb.jpg`,
  file_type: 'image/jpeg',
  original_name: `${name}.jpg`,
  same,
  moves
});

/** «Like innlegg»: one moment stored once per child (with photos), and one without photos. */
async function fakePostDuplicates(page: Page) {
  const sent: Sent[] = [];
  const copy = (uuid: string, about: typeof ELLA, media: number, comments: number) => ({
    uuid,
    about,
    media,
    comments,
    reactions: 1,
    created_at: '2023-03-02T08:15:00.000Z'
  });
  const ski = {
    post_date: '2021-12-11T09:40:17.000Z',
    body: SKI,
    people: [ELLA, JONAS],
    posts: [copy('pd-ella', ELLA, 1, 1), copy('pd-jonas', JONAS, 2, 1)],
    same_media: 1,
    cover: file(1, 'snow-0', true)
  };
  const party = {
    post_date: '2021-06-20T14:00:00.000Z',
    body: 'Bursdagsfeiring hos besteforeldrene',
    people: [ELLA],
    posts: [copy('pd-party1', ELLA, 0, 0), copy('pd-party2', ELLA, 0, 0)],
    same_media: 0,
    cover: null
  };
  let groups = [ski, party];
  const comment = (id: number, moves: boolean) => ({
    id,
    body: 'For en dag! Så flinke dere er.',
    created_at: '2021-12-11T18:00:00.000Z',
    name: 'Ola',
    moves
  });
  const side = (uuid: string, about: typeof ELLA, media: object[], id: number) => ({
    uuid,
    body: SKI,
    about,
    people: [],
    author: 'Kari Nordby',
    visibility: 'family',
    circle: null,
    is_sensitive: false,
    media,
    comments: [comment(id, false)],
    reactions: 1,
    created_at: '2023-03-02T08:15:00.000Z'
  });
  const report = {
    groups: 1,
    removed: 1,
    people: 1,
    media_moved: 1,
    media_same: 1,
    comments_moved: 0,
    comments_same: 1,
    reactions_moved: 1,
    reactions_same: 0
  };
  const detail = {
    post_date: ski.post_date,
    people: [ELLA, JONAS],
    posts: [
      side('pd-ella', ELLA, [file(1, 'snow-0', true)], 1),
      side('pd-jonas', JONAS, [file(2, 'snow-0', true), file(3, 'fjord-0', false, true)], 2)
    ],
    merge: { ...report, added: [JONAS], sensitive: false }
  };

  await page.route(
    (url) => url.pathname.startsWith('/api/posts/duplicates'),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const body = method === 'GET' ? null : (request.postDataJSON() as unknown);
      sent.push({ method, path: url.pathname, query: url.search, body });
      if (url.pathname === '/api/posts/duplicates') return route.fulfill({ json: { groups } });
      if (url.pathname === '/api/posts/duplicates/merge') {
        groups = groups.filter((g) => g !== ski);
        return route.fulfill({ json: report });
      }
      if (url.pathname === '/api/posts/duplicates/pd-ella' && groups.includes(ski))
        return route.fulfill({ json: detail });
      return route.fulfill({ status: 404, json: { error: 'Post not found', code: 'not_found' } });
    }
  );
  return { writes: () => sent.filter((s) => s.method !== 'GET') };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const [device, width] of WIDTHS) {
  test(`clean-up at ${device} width`, async ({ page }) => {
    await fakeCleanup(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/settings/cleanup');
    await expect(page.getByText('Jonathan Berg')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveScreenshot(`settings-cleanup-${device}-light.png`, { fullPage: true });
  });
}

test('two people are merged after the sheet has said exactly what happens', async ({ page }) => {
  const api = await fakeCleanup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/settings/cleanup');

  await page.getByRole('button', { name: 'Slå sammen' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Slå sammen to personer' });
  await expect(
    sheet.getByText(
      'Slå sammen Kari Nordby (5 innlegg, 2 felt, 3 relasjoner) inn i Kari N. Nordby?'
    )
  ).toBeVisible();
  await expect(
    sheet.getByText('Har Kari N. Nordby allerede, så det slettes: 1 felt og 1 relasjon.')
  ).toBeVisible();
  await expect(sheet.getByText('Kari Nordby legges i papirkurven.')).toBeVisible();
  await expect(sheet).toHaveScreenshot('settings-cleanup-merge-desktop-light.png');

  // The two stay where they are; the one kept is marked. The other way round asks again.
  const keepKari = sheet.getByRole('radio', { name: 'Behold Kari Nordby' });
  const keepKariN = sheet.getByRole('radio', { name: 'Behold Kari N. Nordby' });
  await expect(keepKariN).toHaveAttribute('aria-checked', 'true');
  await keepKari.click();
  await expect(keepKari).toHaveAttribute('aria-checked', 'true');
  await expect(
    sheet.getByText('Slå sammen Kari N. Nordby (1 innlegg) inn i Kari Nordby?')
  ).toBeVisible();
  expect(api.sent.filter((s) => s.path.endsWith('/merge-preview')).map((s) => s.query)).toEqual([
    '?keep_uuid=p-kari-n&merge_uuid=p-kari',
    '?keep_uuid=p-kari&merge_uuid=p-kari-n'
  ]);
  await keepKariN.click();
  expect(api.writes()).toEqual([]);

  await sheet.getByRole('button', { name: 'Slå sammen', exact: true }).click();
  await expect(sheet).toBeHidden();
  expect(api.writes()).toEqual([
    {
      method: 'POST',
      path: '/api/contacts/tools/merge',
      query: '',
      body: { keep_uuid: 'p-kari-n', merge_uuid: 'p-kari' }
    }
  ]);
  await expect(page.getByText('Kari Nordby er slått sammen inn i Kari N. Nordby')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kari N. Nordby' })).toBeHidden();
});

test('«not the same person» sets the pair aside at once, with undo', async ({ page }) => {
  const api = await fakeCleanup(page);
  await page.goto('/settings/cleanup');

  await page.getByRole('button', { name: 'Flere valg for Jon Berg · Jonathan Berg' }).click();
  await page.getByRole('menuitem', { name: 'Ikke samme person' }).click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await expect(page.getByText('Jon Berg og Jonathan Berg er satt til side')).toBeVisible();
  await expect(page.getByText('Jonathan Berg', { exact: true })).toBeHidden();
  expect(api.writes()).toEqual([
    {
      method: 'POST',
      path: '/api/contacts/tools/dismiss-duplicate',
      query: '',
      body: { contact1_uuid: 'p-jon', contact2_uuid: 'p-jonathan' }
    }
  ]);
});

test('the same address twice is merged into the copy on the map', async ({ page }) => {
  const api = await fakeCleanup(page);
  await page.goto('/settings/cleanup');
  await page.getByRole('link', { name: /Adresser/ }).click();
  await expect(page).toHaveURL(/\?tab=addresses$/);

  await page.getByRole('button', { name: 'Slå sammen', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(
    dialog.getByText('Slå sammen 2 like adresser til én: Storgata 1, 0150 Oslo?')
  ).toBeVisible();
  await expect(
    dialog.getByText('Kopien som er på kartet, beholdes. Flyttes dit: Anne Vik. 1 kopi slettes.')
  ).toBeVisible();
  expect(api.writes()).toEqual([]);
  await dialog.getByRole('button', { name: 'Slå sammen' }).click();
  await expect(page.getByText('Ingen adresser er lagret flere ganger.')).toBeVisible();
  expect(api.writes()).toEqual([
    {
      method: 'POST',
      path: '/api/addresses/merge',
      query: '',
      body: { keep_id: 2, merge_ids: [1] }
    }
  ]);
});

test('a missing family link is added the right way round, at once and with «Angre»', async ({
  page
}) => {
  const api = await fakeCleanup(page);
  await page.goto('/settings/cleanup?tab=family');
  // The reason names who it goes through, with a link (whose child, whose sibling …)
  const row = page.getByRole('listitem').filter({ hasText: 'Sonja Lie' });
  const why = row.locator('.sub').first();
  await expect(why).toContainText('Forelders forelder er besteforelder');
  await expect(why).toContainText('via Barn Lie');
  await expect(row.getByRole('link', { name: 'Barn Lie' })).toBeVisible();

  // «Ja» adds it straight away (cb066d5): no question, «Angre» in the toast instead.
  await page
    .getByRole('button', { name: 'Ja, legg til: Mor Lie er besteforelder til Sonja Lie' })
    .click();
  await expect(page.getByText('Lagt til: Mor Lie er besteforelder til Sonja Lie')).toBeVisible();
  await expect(page.getByText('Ingen forslag. Familien henger sammen.')).toBeVisible();
  // «Mor is Sonja's grandparent»: the row is Sonja → Mor
  expect(api.writes()).toEqual([
    {
      method: 'POST',
      path: '/api/relationships',
      query: '',
      body: { contact_uuid: 'p-sonja', related_contact_uuid: 'p-mor', type: 'grandparent' }
    }
  ]);
});

test('the tree button shows the suggested link in the family tree, and «Ja» works from there', async ({
  page
}) => {
  const api = await fakeCleanup(page);
  await page.goto('/settings/cleanup?tab=family');
  await page
    .getByRole('button', { name: 'Vis i slektstreet: Mor Lie er besteforelder til Sonja Lie' })
    .click();

  const sheet = page.getByRole('dialog', { name: 'Forslaget i slektstreet' });
  await expect(sheet).toContainText('Forelders forelder er besteforelder');
  await expect(sheet).toContainText('via Barn Lie');
  const tree = sheet.getByRole('group', {
    name: 'Slektstreet rundt Mor Lie er besteforelder til Sonja Lie'
  });
  // The three and their nearest family: Barn's parents and partner, and Sonja's sister. Not
  // Ola's mother: Ola is not one of them.
  for (const name of ['Mor Lie', 'Far Lie', 'Barn Lie', 'Ola Vik', 'Sonja Lie', 'Lise Lie']) {
    await expect(tree.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(tree.getByText('Eva Vik')).toHaveCount(0);
  // Barn is who it goes through; the new link is drawn on its own, dashed, and the line
  // that relates them today (Mor → Barn → Sonja) is highlighted.
  await expect(tree.getByText('Via', { exact: true })).toBeVisible();
  await expect(tree.locator('path.proposed')).toHaveCount(1);
  await expect(tree.locator('path.lineage')).toHaveCount(2);
  await expect(sheet.getByText('Ny kobling hvis du sier ja')).toBeVisible();
  await expect(sheet.getByText('Slik er de i slekt i dag')).toBeVisible();

  await sheet
    .getByRole('button', { name: 'Ja, legg til: Mor Lie er besteforelder til Sonja Lie' })
    .click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Lagt til: Mor Lie er besteforelder til Sonja Lie')).toBeVisible();
  await expect(page.getByText('Ingen forslag. Familien henger sammen.')).toBeVisible();
  expect(api.writes()).toEqual([
    {
      method: 'POST',
      path: '/api/relationships',
      query: '',
      body: { contact_uuid: 'p-sonja', related_contact_uuid: 'p-mor', type: 'grandparent' }
    }
  ]);
});

test('a relationship stored the wrong way round is turned around, at once and with «Angre»', async ({
  page
}) => {
  const api = await fakeCleanup(page);
  await page.goto('/settings/cleanup?tab=relations');

  await expect(
    page.getByText('Fødselsårene passer ikke: Barn Lie (1990) og Mor Lie (1950).')
  ).toBeVisible();
  // «Snu» turns it at once (cb066d5), and the toast says how it stands now.
  await page.getByRole('button', { name: 'Snu', exact: true }).click();
  await expect(page.getByText('Snudd: Mor Lie er forelder til Barn Lie')).toBeVisible();
  await expect(
    page.getByText('Ingen problemer funnet. Alle relasjoner ser konsistente ut.')
  ).toBeVisible();
  expect(api.writes()).toEqual([
    { method: 'PUT', path: '/api/relationships/7', query: '', body: { swap: true } }
  ]);
});

test('a guess from the rest of the family lists the rows it builds on, with links to the people', async ({
  page
}) => {
  await fakeCleanup(page);
  const rune = person('p-rune', 'Rune', 'Haugen', 1979);
  const myrtel = person('p-myrtel', 'Myrtel', 'Haugen');
  const hege = person('p-hege', 'Hege', 'Stavnesli');
  // Registered last, so it answers before fakeCleanup's route
  await page.route('**/api/relationships/consistency', (route) =>
    route.fulfill({
      json: {
        issues: [
          {
            type: 'direction',
            severity: 'low',
            rel_id: 8,
            contact1: myrtel,
            contact2: rune,
            rel_type: 'parent',
            message: 'Rune is stored as parent of Myrtel; the family suggests the reverse',
            reason: 'generation',
            suggest_swap: true,
            evidence: [
              { rel_id: 9, contact1: hege, contact2: myrtel, rel_type: 'parent' },
              { rel_id: 10, contact1: rune, contact2: hege, rel_type: 'spouse' }
            ]
          }
        ]
      }
    })
  );
  await page.goto('/settings/cleanup?tab=relations');

  await expect(
    page.getByText('Én annen relasjon tilsier motsatt retning. En av dem er feil.')
  ).toBeVisible();
  const builtOn = page.getByRole('list', { name: 'Bygger på' });
  await expect(builtOn.getByRole('listitem')).toHaveText([
    'Myrtel Haugen er registrert som forelder til Hege Stavnesli',
    'Hege Stavnesli er registrert som ektefelle til Rune Haugen'
  ]);
  await expect(builtOn.getByRole('link', { name: 'Hege Stavnesli' }).first()).toHaveAttribute(
    'href',
    '/contacts/p-hege'
  );
});

for (const [device, width] of WIDTHS) {
  test(`the same post twice, side by side at ${device} width`, async ({ page }) => {
    await fakePostDuplicates(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/settings/cleanup?tab=posts');
    await expect(page.getByText('Bursdagsfeiring hos besteforeldrene')).toBeVisible({
      timeout: 15_000
    });
    await expect(page).toHaveScreenshot(`settings-cleanup-posts-${device}-light.png`, {
      fullPage: true
    });
    await page.getByRole('button', { name: /^Første skidag/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Samme innlegg 2 ganger' });
    await expect(sheet.getByTestId('post-merge-plan')).toBeVisible();
    await expect(sheet).toHaveScreenshot(`settings-cleanup-posts-sheet-${device}-light.png`);
  });
}

test('a row opens the copies side by side, and «Slå sammen» there says first what it does', async ({
  page
}) => {
  const api = await fakePostDuplicates(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/settings/cleanup?tab=posts');

  await page.getByRole('button', { name: /^Første skidag/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Samme innlegg 2 ganger' });
  const plan = sheet.getByTestId('post-merge-plan');
  await expect(plan).toContainText('Flyttes over til kopi 1: Jonas Nordby, 1 bilde og 1 reaksjon.');
  await expect(plan).toContainText(
    'Fantes allerede på kopi 1, så det blir med kopien i papirkurven: 1 bilde og 1 kommentar.'
  );
  await expect(plan).toContainText('Kopi 2 legges i papirkurven.');

  // A photo opens large on top of the sheet, which is still there when it closes
  await sheet.getByRole('button', { name: 'Bilde 2 av 2, Bare her' }).click();
  const viewer = page.getByRole('dialog', { name: 'Kopi 2' });
  await expect(viewer.getByText('Bare her')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(sheet).toBeVisible();
  expect(api.writes()).toEqual([]);

  await sheet.getByRole('button', { name: 'Slå sammen', exact: true }).click();
  await expect(sheet).toBeHidden();
  expect(api.writes()).toEqual([
    { method: 'POST', path: '/api/posts/duplicates/merge', query: '', body: { uuids: ['pd-ella'] } }
  ]);
  await expect(page.getByText('Innleggene er slått sammen')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Første skidag/ })).toBeHidden();
});

test('a member sees no clean-up', async ({ page }) => {
  await fakeCleanup(page);
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { user: { ...ME.user, role: 'member' } } })
  );
  await page.goto('/settings/cleanup');
  await expect(page.getByText('Bare for administratorer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Slå sammen' })).toBeHidden();
});
