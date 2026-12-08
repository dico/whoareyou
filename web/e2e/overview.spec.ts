// Kontaktoversikt (/contacts/overview) with the report faked: pictures at phone and desktop
// width, v1's links still opening the same view, a missing phone number, a parent's number and
// a birthday typed into their cells (saved on the right person), a filter from the sheet that
// ends up in the URL, and the ways in from a group, a label and Personer.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { CLASS_PAGE, GROUP_DIRECTORY } from './groups.ts';

type Value = { id: number; value: string; label: string | null; protocol: string | null };
type Person = {
  uuid: string;
  first_name: string;
  last_name: string;
  birth: [number | null, number | null, number | null];
  fields: Record<string, Value[]>;
  parents?: string[];
};

const tel = (id: number, value: string): Value => ({ id, value, label: null, protocol: 'tel:' });
const mail = (id: number, value: string): Value => ({
  id,
  value,
  label: null,
  protocol: 'mailto:'
});

/** A class of three, and their parents. */
const PEOPLE: Person[] = [
  {
    uuid: 'ella',
    first_name: 'Ella',
    last_name: 'Nordby',
    birth: [17, 5, 2018],
    fields: { phone: [tel(1, '911 11 111')], email: [mail(2, 'ella@example.com')] },
    parents: ['kari', 'ola']
  },
  {
    uuid: 'jonas',
    first_name: 'Jonas',
    last_name: 'Berg',
    birth: [3, 2, 2018],
    fields: {},
    parents: ['mona']
  },
  {
    uuid: 'sofie',
    first_name: 'Sofie',
    last_name: 'Haugen',
    birth: [null, null, null],
    fields: { email: [mail(3, 'sofie@example.com')] },
    parents: []
  },
  {
    uuid: 'kari',
    first_name: 'Kari',
    last_name: 'Nordby',
    birth: [2, 3, 1985],
    fields: { phone: [tel(4, '922 22 222')] }
  },
  { uuid: 'ola', first_name: 'Ola', last_name: 'Nordby', birth: [null, null, 1984], fields: {} },
  { uuid: 'mona', first_name: 'Mona', last_name: 'Berg', birth: [null, null, null], fields: {} }
];
const CLASS = ['ella', 'jonas', 'sofie'];

const FIELD_TYPES = {
  types: [
    { id: 1, name: 'phone', icon: null, protocol: 'tel:', is_system: 1 },
    { id: 2, name: 'email', icon: null, protocol: 'mailto:', is_system: 1 }
  ]
};
const LABELS = {
  labels: [{ id: 19, name: 'Klasse 3B', color: '#3b82f6', category: 'other', contact_count: 3 }]
};

type Sent = { method: string; path: string; body: Record<string, unknown> };
type Request = {
  filters: { type: string; uuid?: string; id?: number; field?: string; mode?: string }[];
  columns: { type: string; field?: string; role?: string; fields?: string[] }[];
};

/** The report and the writes the table makes, kept in memory; what was sent is kept too. */
async function fakeReport(page: Page) {
  const people = structuredClone(PEOPLE);
  const byId = new Map(people.map((p) => [p.uuid, p]));
  const sent: Sent[] = [];
  const reports: Request[] = [];
  let nextId = 100;

  const fieldsOf = (p: Person, names: string[]) =>
    Object.fromEntries(names.flatMap((n) => (p.fields[n]?.length ? [[n, p.fields[n]]] : [])));

  function report(request: Request) {
    const fieldNames = request.columns.flatMap((c) => (c.type === 'field' ? [c.field ?? ''] : []));
    const relation = request.columns.filter((c) => c.type === 'relation');
    const relFields = relation.flatMap((c) => c.fields ?? []);
    const rows = CLASS.map((uuid) => byId.get(uuid)!)
      .filter((p) =>
        request.filters.every((f) =>
          f.type === 'field' && f.mode === 'missing' ? !p.fields[f.field ?? '']?.length : true
        )
      )
      .map((p) => ({
        uuid: p.uuid,
        first_name: p.first_name,
        last_name: p.last_name,
        nickname: null,
        birth_day: p.birth[0],
        birth_month: p.birth[1],
        birth_year: p.birth[2],
        deceased_date: null,
        is_favorite: false,
        avatar: null,
        fields: fieldsOf(p, fieldNames),
        ...(request.columns.some((c) => c.type === 'groups') && {
          groups: [{ uuid: 'g-class', name: '3B' }]
        }),
        ...(relation.length && {
          relations: {
            parent: (p.parents ?? []).map((uuid) => {
              const o = byId.get(uuid)!;
              return {
                uuid,
                first_name: o.first_name,
                last_name: o.last_name,
                deceased: false,
                fields: fieldsOf(o, relFields)
              };
            })
          }
        })
      }));
    return { total: rows.length, truncated: false, rows };
  }

  await page.route(
    (url) =>
      url.pathname === '/api/reports/contacts' ||
      url.pathname === '/api/labels' ||
      url.pathname === '/api/companies/directory' ||
      url.pathname === '/api/companies/g-class/page' ||
      url.pathname.startsWith('/api/contacts/'),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      if (url.pathname === '/api/reports/contacts') {
        reports.push(body as Request);
        return route.fulfill({ json: report(body as Request) });
      }
      if (url.pathname === '/api/labels') return route.fulfill({ json: LABELS });
      if (url.pathname === '/api/companies/directory') {
        return route.fulfill({ json: GROUP_DIRECTORY });
      }
      if (url.pathname === '/api/companies/g-class/page')
        return route.fulfill({ json: CLASS_PAGE });
      if (url.pathname === '/api/contacts/field-types/list') {
        return route.fulfill({ json: FIELD_TYPES });
      }
      const field = /^\/api\/contacts\/([^/]+)\/fields(?:\/(\d+))?$/.exec(url.pathname);
      if (field && method !== 'GET') {
        sent.push({ method, path: url.pathname, body });
        const p = byId.get(field[1] ?? '')!;
        const typeName = body.field_type_id === 2 ? 'email' : 'phone';
        const id = field[2] ? Number(field[2]) : nextId++;
        const name = Object.keys(p.fields).find((n) => p.fields[n]?.some((v) => v.id === id));
        const type = name ?? typeName;
        const list = (p.fields[type] ??= []);
        const at = list.findIndex((v) => v.id === id);
        if (method === 'DELETE') {
          list.splice(at, 1);
          return route.fulfill({ json: { message: 'ok' } });
        }
        const value = { ...(type === 'email' ? mail : tel)(id, String(body.value)) };
        if (at >= 0) list[at] = value;
        else list.push(value);
        return route.fulfill({
          status: field[2] ? 200 : 201,
          json: { field: { ...value, type, icon: null } }
        });
      }
      const contact = /^\/api\/contacts\/([^/]+)$/.exec(url.pathname);
      if (contact && method === 'PUT' && byId.has(contact[1] ?? '')) {
        sent.push({ method, path: url.pathname, body });
        const p = byId.get(contact[1] ?? '')!;
        if ('birth_day' in body) {
          p.birth = [body.birth_day, body.birth_month, body.birth_year] as Person['birth'];
        }
        return route.fulfill({
          json: {
            contact: {
              uuid: p.uuid,
              first_name: p.first_name,
              last_name: p.last_name,
              nickname: null,
              birth_day: p.birth[0],
              birth_month: p.birth[1],
              birth_year: p.birth[2],
              how_we_met: null,
              notes: null,
              is_favorite: false,
              visibility: 'shared',
              created_at: '2026-01-01T00:00:00.000Z',
              updated_at: '2026-12-05T12:00:00.000Z'
            }
          }
        });
      }
      return route.fallback();
    }
  );
  return { sent, reports };
}

/** v1's link from the brief: a label, birthday, phone and e-mail, by first name. */
const V1_LINK =
  '/v2/contacts/overview?v=' +
  encodeURIComponent(
    JSON.stringify({
      filters: [{ type: 'label', id: 19 }],
      columns: [
        { type: 'birthday' },
        { type: 'field', field: 'phone' },
        { type: 'field', field: 'email' }
      ],
      sort: 'first'
    })
  );

const grid = (page: Page) => page.getByRole('grid', { name: 'Kontaktoversikt' });
const cellOf = (page: Page, name: string, column: string) =>
  grid(page).locator(`tbody tr:has(td:first-child:has-text("${name}")) td[data-label="${column}"]`);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });
    for (const [device, width] of [
      ['phone', 390],
      ['desktop', 1440]
    ] as const) {
      if (theme === 'dark' && device === 'phone') continue;
      test(`table at ${device} width`, async ({ page }) => {
        await fakeReport(page);
        await page.setViewportSize({ width, height: 900 });
        await page.goto(V1_LINK);
        await expect(cellOf(page, 'Ella Nordby', 'Telefon')).toHaveText('911 11 111');
        await expect(page.getByText('Merkelapp: Klasse 3B', { exact: true })).toBeVisible();
        await expect(page).toHaveScreenshot(`overview-${device}-${theme}.png`);
      });
    }
  });
}

test("v1's links open the same view, and the page itself does not scroll", async ({ page }) => {
  const { reports } = await fakeReport(page);
  await page.setViewportSize({ width: 1440, height: 500 });
  await page.goto(V1_LINK);
  const headers = grid(page).locator('thead th .sort');
  await expect(headers).toHaveText(['Navn', 'Fødselsdato', 'Telefon', 'E-post']);
  await expect(page.getByText('3 personer', { exact: true })).toBeVisible();
  expect(reports.at(-1)).toEqual({
    filters: [{ type: 'label', id: 19 }],
    columns: [
      { type: 'field', field: 'email' },
      { type: 'field', field: 'phone' }
    ]
  });
  await expect(grid(page).getByRole('columnheader', { name: /Telefon/ })).toContainText(
    '2 mangler'
  );
  // A work surface: the window never scrolls, the table's box does
  expect(await page.evaluate(() => document.scrollingElement?.scrollHeight)).toBeLessThanOrEqual(
    500
  );

  // v1's contact list sent plain params, and a label by name
  await page.goto('/v2/contacts/overview?company=g-class&company_name=3B&label=Klasse%203B');
  await expect(page.getByText('I 3B', { exact: true })).toBeVisible();
  await expect(page.getByText('Merkelapp: Klasse 3B', { exact: true })).toBeVisible();
  await expect
    .poll(() => reports.at(-1)?.filters)
    .toEqual([
      { type: 'group', uuid: 'g-class', subgroups: true },
      { type: 'label', id: 19 }
    ]);
});

test('types a missing number, a parent’s number and a birthday into their cells', async ({
  page
}) => {
  const { sent } = await fakeReport(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    '/v2/contacts/overview?v=' +
      encodeURIComponent(
        JSON.stringify({
          filters: [],
          columns: [
            { type: 'birthday' },
            { type: 'field', field: 'phone' },
            { type: 'relation', role: 'parent', fields: ['phone'] }
          ]
        })
      )
  );
  await page.getByRole('button', { name: 'Rediger i tabellen' }).click();

  // Jonas has no phone: typing starts on the cell, Enter saves on Jonas
  await cellOf(page, 'Jonas Berg', 'Telefon').click();
  await page.keyboard.type('933 33 333');
  await page.keyboard.press('Enter');
  await expect(cellOf(page, 'Jonas Berg', 'Telefon')).toHaveText('933 33 333');
  expect(sent.at(-1)).toEqual({
    method: 'POST',
    path: '/api/contacts/jonas/fields',
    body: { field_type_id: 1, value: '933 33 333' }
  });

  // Ola, Ella's dad, has no number: it is saved on Ola, not on Ella
  await cellOf(page, 'Ella Nordby', 'Forelder · telefon').click();
  await grid(page).getByRole('textbox', { name: 'Forelder · telefon, Ola' }).fill('944 44 444');
  await page.keyboard.press('Enter');
  await expect(cellOf(page, 'Ella Nordby', 'Forelder · telefon')).toContainText('944 44 444');
  expect(sent.at(-1)).toEqual({
    method: 'POST',
    path: '/api/contacts/ola/fields',
    body: { field_type_id: 1, value: '944 44 444' }
  });

  // Sofie has no parents registered: the cell is grey and says why
  await expect(cellOf(page, 'Sofie Haugen', 'Forelder · telefon')).toHaveAttribute(
    'title',
    'Ingen forelder registrert'
  );

  // A birthday as it is typed; what is not a date stays open with the reason
  await cellOf(page, 'Sofie Haugen', 'Fødselsdato').click();
  const birthday = grid(page).getByRole('textbox', { name: 'Fødselsdato' });
  await birthday.fill('31.02.2018');
  await page.keyboard.press('Enter');
  await expect(
    grid(page).getByText('Skriv datoen som 17.05.2012, 17.05 eller 2012', { exact: true })
  ).toBeVisible();
  await birthday.fill('3. des 2018');
  await page.keyboard.press('Enter');
  await expect(cellOf(page, 'Sofie Haugen', 'Fødselsdato')).toHaveText('3. desember 2018');
  expect(sent.at(-1)).toEqual({
    method: 'PUT',
    path: '/api/contacts/sofie',
    body: { birth_day: 3, birth_month: 12, birth_year: 2018 }
  });

  // Emptying a number removes it
  await cellOf(page, 'Ella Nordby', 'Telefon').click();
  await grid(page).getByRole('textbox', { name: 'Telefon' }).fill('');
  await page.keyboard.press('Enter');
  await expect(cellOf(page, 'Ella Nordby', 'Telefon')).toHaveText('–');
  expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/contacts/ella/fields/1' });
});

test('a filter from the sheet ends up in the URL, and «Nullstill» clears it', async ({ page }) => {
  const { reports } = await fakeReport(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/contacts/overview');
  // Nothing in the link or this browser: birthday, age, phone and e-mail
  await expect(grid(page).locator('thead th .sort')).toHaveText([
    'Navn',
    'Fødselsdato',
    'Alder',
    'Telefon',
    'E-post'
  ]);
  await expect(page.getByText('3 personer', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Legg til filter' });
  await sheet.getByLabel('Filtrer på').selectOption({ label: 'Har eller mangler opplysning' });
  await sheet.getByLabel('Hvordan').selectOption({ label: 'mangler' });
  await sheet.getByLabel('Opplysning').selectOption({ label: 'Telefon' });
  await sheet.getByRole('button', { name: 'Legg til' }).click();

  await expect(page.getByText('Mangler telefon', { exact: true })).toBeVisible();
  await expect(grid(page).locator('tbody tr')).toHaveCount(2);
  await expect(page.getByText('2 personer', { exact: true })).toBeVisible();
  await expect
    .poll(() => reports.at(-1)?.filters)
    .toEqual([{ type: 'field', field: 'phone', mode: 'missing' }]);
  await expect(page).toHaveURL(/mode%22%3A%22missing/);

  // Back after a reload: the link holds the view
  await page.reload();
  await expect(page.getByText('Mangler telefon', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nullstill' }).click();
  await expect(grid(page).locator('tbody tr')).toHaveCount(3);
});

test('ways in: a group, a label and Personer', async ({ page }) => {
  await fakeReport(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto('/v2/groups/g-class');
  await page.getByRole('button', { name: 'Mer om 3B' }).click();
  await page.getByRole('menuitem', { name: 'Vis som tabell' }).click();
  await expect(page).toHaveURL(/\/v2\/contacts\/overview\?v=/);
  await expect(page.getByText('I 3B', { exact: true })).toBeVisible();

  await page.goto('/v2/contacts?q=Ola');
  const table = page.getByRole('link', { name: 'Tabell' });
  await expect(table).toHaveAttribute(
    'href',
    '/v2/contacts/overview?v=' +
      encodeURIComponent(JSON.stringify({ filters: [{ type: 'name', value: 'Ola' }] }))
  );
});
