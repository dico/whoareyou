// Opprydding under Innstillinger (admins), with v1's clean-up routes faked: pictures at phone
// and desktop width and of the merge sheet; and for each tab, that nothing is sent before the
// question that says what will change is answered, and what is sent after. A member sees
// none of it.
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
        type_id: 5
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
      if (path === '/api/relationships/suggestions/dismissed')
        return route.fulfill({ json: { dismissed: [] } });
      if (path === '/api/relationships' && method === 'POST') {
        state.suggestions = [];
        return route.fulfill({ status: 201, json: { message: 'Relationship created' } });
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

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const [device, width] of WIDTHS) {
  test(`clean-up at ${device} width`, async ({ page }) => {
    await fakeCleanup(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/v2/settings/cleanup');
    await expect(page.getByText('Jonathan Berg')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveScreenshot(`settings-cleanup-${device}-light.png`, { fullPage: true });
  });
}

test('two people are merged after the sheet has said exactly what happens', async ({ page }) => {
  const api = await fakeCleanup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/settings/cleanup');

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

  // The other way round asks the server again
  await sheet.getByRole('button', { name: 'Behold Kari Nordby' }).click();
  await expect(
    sheet.getByText('Slå sammen Kari N. Nordby (1 innlegg) inn i Kari Nordby?')
  ).toBeVisible();
  expect(api.sent.filter((s) => s.path.endsWith('/merge-preview')).map((s) => s.query)).toEqual([
    '?keep_uuid=p-kari-n&merge_uuid=p-kari',
    '?keep_uuid=p-kari&merge_uuid=p-kari-n'
  ]);
  await sheet.getByRole('button', { name: 'Behold Kari N. Nordby' }).click();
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

test('«not the same person» asks first, and sets the pair aside', async ({ page }) => {
  const api = await fakeCleanup(page);
  await page.goto('/v2/settings/cleanup');

  await page.getByRole('button', { name: 'Flere valg for Jon Berg · Jonathan Berg' }).click();
  await page.getByRole('menuitem', { name: 'Ikke samme person' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(
    dialog.getByText('Er Jon Berg og Jonathan Berg to forskjellige personer?')
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Avbryt' }).click();
  expect(api.writes()).toEqual([]);

  await page.getByRole('button', { name: 'Flere valg for Jon Berg · Jonathan Berg' }).click();
  await page.getByRole('menuitem', { name: 'Ikke samme person' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sett til side' }).click();
  await expect(page.getByText('Jonathan Berg')).toBeHidden();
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
  await page.goto('/v2/settings/cleanup');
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

test('a missing family link is added the right way round', async ({ page }) => {
  const api = await fakeCleanup(page);
  await page.goto('/v2/settings/cleanup?tab=family');

  await page.getByRole('main').getByRole('button', { name: 'Legg til', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByText('Legg til: Mor Lie er besteforelder til Sonja Lie?')).toBeVisible();
  expect(api.writes()).toEqual([]);
  await dialog.getByRole('button', { name: 'Legg til', exact: true }).click();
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

test('a relationship stored the wrong way round is turned around', async ({ page }) => {
  const api = await fakeCleanup(page);
  await page.goto('/v2/settings/cleanup?tab=relations');

  await expect(
    page.getByText('Fødselsårene passer ikke: Barn Lie (1990) og Mor Lie (1950).')
  ).toBeVisible();
  await page.getByRole('button', { name: 'Snu', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(
    dialog.getByText(
      'Nå: Barn Lie er forelder til Mor Lie. Etter: Mor Lie er forelder til Barn Lie.'
    )
  ).toBeVisible();
  expect(api.writes()).toEqual([]);
  await dialog.getByRole('button', { name: 'Snu', exact: true }).click();
  await expect(
    page.getByText('Ingen problemer funnet. Alle relasjoner ser konsistente ut.')
  ).toBeVisible();
  expect(api.writes()).toEqual([
    { method: 'PUT', path: '/api/relationships/7', query: '', body: { swap: true } }
  ]);
});

test('a member sees no clean-up', async ({ page }) => {
  await fakeCleanup(page);
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { user: { ...ME.user, role: 'member' } } })
  );
  await page.goto('/v2/settings/cleanup');
  await expect(page.getByText('Bare for administratorer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Slå sammen' })).toBeHidden();
});
