// «Hent fra profil» (/contacts/import#p=…): what the Chrome extension (extension/
// extract-profile.js) sends from a LinkedIn or Facebook profile. The person is found by the
// profile's link or by name (or made new), only what is new and does not clash is ticked, and
// Facebook's family becomes relationships the right way round. The API is faked (fixtures.ts).
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { GRAPH } from './tree.ts';

/** What the extension does (extension/background.js): JSON → UTF-8 → base64url. */
const hashOf = (data: unknown) => '#p=' + Buffer.from(JSON.stringify(data)).toString('base64url');

const PROFILE = {
  v: 1,
  kind: 'profile',
  headline: null,
  photo_url: null,
  location: null,
  hometown: null,
  birthday: null,
  jobs: [],
  education: [],
  family: [],
  family_count: null
};

const MARTE = {
  ...PROFILE,
  source: 'linkedin',
  url: 'https://www.linkedin.com/in/marte-haugen/',
  name: 'Marte Haugen',
  headline: 'Prosjektleder i Fosen IKT · Lagleder i Byåsen J2018',
  photo_url: 'https://media.licdn.example/marte.jpg',
  location: 'Trondheim, Trøndelag, Norge',
  jobs: [
    {
      company: 'Fosen IKT AS',
      title: 'Prosjektleder',
      start: { year: 2021, month: 3 },
      end: null,
      current: true
    },
    { company: 'Byåsen J2018', title: 'Lagleder', start: null, end: null, current: true },
    { company: 'Byåsen J2018', title: 'Trener', start: null, end: null, current: true }
  ],
  education: [{ school: 'NTNU', degree: 'Master, Informatikk', start_year: 2010, end_year: 2012 }]
};

const OLA = {
  ...PROFILE,
  source: 'facebook',
  url: 'https://www.facebook.com/ola.nordby',
  name: 'Ola Nordby',
  photo_url: 'https://scontent.fbcdn.example/ola.jpg',
  location: 'Myking, Hordaland, Norway',
  hometown: 'Bergen, Hordaland',
  birthday: { day: 9, month: 1, year: null },
  education: [{ school: 'Garnes VGS', degree: null, start_year: null, end_year: 1996 }],
  family: [
    { name: 'Kari Nordby', relation: 'Kone', url: 'https://www.facebook.com/kari.nordby' },
    { name: 'Ella Nordby', relation: 'Datter', url: null },
    { name: 'Per Nordby', relation: 'Bror', url: 'https://www.facebook.com/per.nordby' },
    { name: 'Marte Haugen', relation: 'Kusine', url: null },
    {
      name: 'Nora Nordby',
      relation: 'Niese',
      url: 'https://www.facebook.com/profile.php?id=100001234'
    }
  ],
  family_count: 5
};

const TYPES = {
  types: [
    { id: 1, name: 'parent', inverse_name: 'child', category: 'family' },
    { id: 2, name: 'spouse', inverse_name: 'spouse', category: 'family' },
    { id: 3, name: 'sibling', inverse_name: 'sibling', category: 'family' },
    { id: 4, name: 'grandparent', inverse_name: 'grandchild', category: 'family' },
    { id: 5, name: 'uncle_aunt', inverse_name: 'nephew_niece', category: 'family' },
    { id: 6, name: 'cousin', inverse_name: 'cousin', category: 'family' },
    { id: 7, name: 'partner', inverse_name: 'partner', category: 'family' },
    { id: 20, name: 'friend', inverse_name: 'friend', category: 'social' }
  ]
};

/** A picture for the profile's photo and the server's remote-image fetch. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==',
  'base64'
);

type Sent = { method: string; path: string; body: unknown }[];

/** The writes the page sends, and the routes this page needs beyond fixtures.ts. */
async function fakeImport(page: Page, byLink: Record<string, string[]> = {}): Promise<Sent> {
  const sent: Sent = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/') || request.method() === 'GET') return;
    if (url.pathname === '/api/contacts/by-links' || url.pathname === '/api/auth/refresh') return;
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = 'form';
    }
    sent.push({ method: request.method(), path: url.pathname, body });
  });
  // The profile's picture as the page shows it: a face-coloured circle
  await page.route(/(licdn|fbcdn)\.example/, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#94a3b8"/><circle cx="100" cy="80" r="40" fill="#f1c9a5"/><rect x="45" y="130" width="110" height="70" rx="40" fill="#475569"/></svg>'
    })
  );
  let next = 5000;
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      if (url.pathname === '/api/contacts/by-links') {
        const { urls } = request.postDataJSON() as { urls: string[] };
        const people = (uuids: string[]) =>
          uuids.map((uuid) => GRAPH.people.find((p) => p.uuid === uuid));
        return route.fulfill({
          json: { links: urls.map((u) => ({ url: u, people: people(byLink[u] ?? []) })) }
        });
      }
      if (url.pathname === '/api/relationships/types') return route.fulfill({ json: TYPES });
      if (url.pathname === '/api/media/remote-image') {
        return route.fulfill({ contentType: 'image/png', body: PNG });
      }
      if (method === 'POST' && /^\/api\/contacts\/[^/]+\/photos$/.test(url.pathname)) {
        return route.fulfill({
          status: 201,
          json: { photo: { id: ++next, file_path: '/uploads/p.png', is_primary: true } }
        });
      }
      if (method === 'POST' && url.pathname === '/api/companies') {
        const { name } = request.postDataJSON() as { name: string };
        return route.fulfill({
          status: 201,
          json: { company: { id: ++next, uuid: `g-${++next}`, name } }
        });
      }
      if (method === 'POST' && /^\/api\/companies\/[^/]+\/employees$/.test(url.pathname)) {
        return route.fulfill({ status: 201, json: { message: 'Employee added', link_id: ++next } });
      }
      if (method === 'PUT' && url.pathname.startsWith('/api/companies/employees/')) {
        return route.fulfill({ json: { message: 'Employment updated' } });
      }
      if (method === 'POST' && url.pathname === '/api/addresses') {
        return route.fulfill({ status: 201, json: { address_id: ++next } });
      }
      return route.fallback();
    }
  );
  return sent;
}

const FIRST = { timeout: 20_000 };

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-09T12:00:00+01:00'));
});

test('LinkedIn: found by the link, what is new is ticked, a clashing job is not', async ({
  page
}) => {
  const sent = await fakeImport(page, { [MARTE.url]: ['p-marte'] });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto('/contacts/import' + hashOf(MARTE));
  await expect(page.getByRole('heading', { level: 1, name: 'Hent fra profil' })).toBeVisible(FIRST);
  // Read once, then gone from the address
  await expect(page).toHaveURL(/\/contacts\/import$/);

  const who = page.getByRole('radio', { name: /^Marte Haugen/ });
  await expect(who).toHaveAttribute('aria-checked', 'true');
  await expect(who.getByText('Har denne profilen')).toBeVisible();

  const box = (name: string) => page.getByRole('checkbox', { name, exact: true });
  await expect(box('Profil på LinkedIn')).toBeChecked();
  await expect(box('Profilbilde')).toBeChecked();
  await expect(box('Bor i')).toBeChecked();
  await expect(box('Prosjektleder')).toBeChecked();
  await expect(box('NTNU')).toBeChecked();
  // Lagleder in Byåsen J2018 is there already; Trener there clashes with it
  await expect(box('Trener')).not.toBeChecked();
  await expect(page.getByText('Erstatter: Lagleder')).toBeVisible();
  // «Bor i» is a place, not an address: a line in the notes
  await expect(page.getByText('Legges i notatene').first()).toBeVisible();
  await expect(page.getByText(/Har allerede: Lagleder \(Byåsen J2018\)/)).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('profile-import-linkedin.png'),
    fullPage: true
  });

  await page.getByRole('button', { name: 'Lagre det som er krysset av' }).click();
  await expect(page).toHaveURL(/\/contacts\/p-marte$/, FIRST);
  await expect(page.getByText('Lagret 5 fra profilen på Marte Haugen')).toBeVisible();

  expect(sent).toEqual([
    {
      method: 'POST',
      path: '/api/contacts/p-marte/fields',
      body: { field_type_id: 6, value: MARTE.url }
    },
    { method: 'POST', path: '/api/contacts/p-marte/photos', body: 'form' },
    {
      method: 'PUT',
      path: '/api/contacts/p-marte',
      body: { notes: 'Bor i Trondheim, Trøndelag, Norge' }
    },
    // «Fosen IKT AS» is the group «Fosen IKT» that is there already
    {
      method: 'POST',
      path: '/api/companies/g-work/employees',
      body: {
        contact_uuid: 'p-marte',
        title: 'Prosjektleder',
        start_date: '2021-03-01',
        end_date: null
      }
    },
    { method: 'POST', path: '/api/companies', body: { name: 'NTNU', type: 'school' } },
    {
      method: 'POST',
      path: expect.stringMatching(/^\/api\/companies\/g-\d+\/employees$/),
      body: {
        contact_uuid: 'p-marte',
        title: 'Master, Informatikk',
        start_date: '2010-08-01',
        end_date: '2012-06-30'
      }
    }
  ]);
});

test('Facebook: found by name, and the family as relationships the right way round', async ({
  page
}) => {
  const sent = await fakeImport(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/contacts/import' + hashOf(OLA));
  const who = page.getByRole('radio', { name: /^Ola Nordby/ });
  await expect(who).toHaveAttribute('aria-checked', 'true', FIRST);
  await expect(who.getByText('Samme navn')).toBeVisible();

  const box = (name: string) => page.getByRole('checkbox', { name, exact: true });
  await expect(box('Bursdag')).toBeChecked();
  await expect(box('Fra')).toBeChecked();
  await expect(box('Garnes VGS')).toBeChecked();

  // Kari (you) and Ella are linked to Ola already; Per and Marte are matched by name;
  // nobody is called Nora Nordby.
  const family = page.locator('section', { has: page.getByRole('heading', { name: 'Familie' }) });
  await expect(box('Kari Nordby')).toBeDisabled();
  await expect(box('Kari Nordby')).not.toBeChecked();
  await expect(box('Ella Nordby')).not.toBeChecked();
  await expect(family.getByText('Allerede koblet')).toHaveCount(2);
  await expect(box('Per Nordby')).toBeChecked();
  await expect(box('Marte Haugen')).toBeChecked();
  await expect(box('Nora Nordby')).not.toBeChecked();
  await expect(box('Nora Nordby')).toBeDisabled();
  await page.screenshot({
    path: test.info().outputPath('profile-import-facebook-phone.png'),
    fullPage: true
  });

  // Picking someone who is linked already says so, and the pick can still be undone
  const noraRow = family.getByRole('listitem').filter({ hasText: 'Nora Nordby' });
  await noraRow.getByRole('combobox', { name: 'Hvem i WhoareYou' }).fill('Ella');
  await page.getByRole('option', { name: /Ella Nordby/ }).click();
  await expect(noraRow.getByText('Allerede koblet')).toBeVisible();
  await noraRow.getByRole('button', { name: 'Bytt person' }).click();
  await expect(noraRow.getByRole('combobox', { name: 'Relasjon' })).toBeVisible();

  await family.getByRole('button', { name: 'Ny person' }).click();
  await expect(box('Nora Nordby')).toBeChecked();
  await page.screenshot({
    path: test.info().outputPath('profile-import-facebook-family.png'),
    fullPage: true
  });

  await page.getByRole('button', { name: 'Lagre det som er krysset av' }).click();
  await expect(page).toHaveURL(/\/contacts\/p-ola$/, FIRST);

  const writes = sent.map((s) => `${s.method} ${s.path} ${JSON.stringify(s.body)}`);
  expect(writes).toContain('PUT /api/contacts/p-ola {"birth_day":9,"birth_month":1}');
  // «Bor i» and «Fra» are lines in the notes, the one after the other
  expect(writes).toContain(
    'PUT /api/contacts/p-ola {"notes":"Bor i Myking, Hordaland, Norway\\nFra Bergen, Hordaland"}'
  );
  // Per is Ola's brother; Marte is Ola's cousin
  expect(writes).toContain(
    'POST /api/relationships {"contact_uuid":"p-ola","related_contact_uuid":"p-per","type":"sibling"}'
  );
  expect(writes).toContain(
    'POST /api/relationships {"contact_uuid":"p-ola","related_contact_uuid":"p-marte","type":"cousin"}'
  );
  // Nora is made, gets her Facebook link, and is Ola's niece: Ola is her uncle
  expect(writes).toContain('POST /api/contacts {"first_name":"Nora","last_name":"Nordby"}');
  const nora = writes.find((w) => w.includes('"type":"uncle_aunt"')) ?? '';
  expect(nora).toMatch(
    /^POST \/api\/relationships \{"contact_uuid":"new-\d+","related_contact_uuid":"p-ola","type":"uncle_aunt"\}$/
  );
  expect(
    writes.some((w) =>
      /^POST \/api\/contacts\/new-\d+\/fields .*profile\.php\?id=100001234/.test(w)
    )
  ).toBe(true);
  expect(writes.filter((w) => w.includes('/api/relationships'))).toHaveLength(3);
});

test('nobody with the name: a new person, named from the profile', async ({ page }) => {
  const sent = await fakeImport(page);
  await page.goto(
    '/contacts/import' +
      hashOf({
        ...PROFILE,
        source: 'linkedin',
        url: 'https://www.linkedin.com/in/synne-brekke/',
        name: 'Synne Brekke',
        location: 'Oslo'
      })
  );
  await expect(page.getByText(/Fant ingen med dette navnet/)).toBeVisible(FIRST);
  await expect(page.getByRole('radio', { name: /^Ny person/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  const form = page.getByRole('form', { name: 'Hent fra profil' });
  await expect(form.getByLabel('Fornavn')).toHaveValue('Synne');
  await expect(form.getByLabel(/^Etternavn/)).toHaveValue('Brekke');
  await page.screenshot({ path: test.info().outputPath('profile-import-new.png'), fullPage: true });

  await page.getByRole('button', { name: 'Lagre det som er krysset av' }).click();
  await expect(page).toHaveURL(/\/contacts\/new-\d+$/, FIRST);
  expect(sent[0]).toEqual({
    method: 'POST',
    path: '/api/contacts',
    body: { first_name: 'Synne', last_name: 'Brekke' }
  });
  expect(sent.map((s) => s.path)).toEqual([
    '/api/contacts',
    expect.stringMatching(/^\/api\/contacts\/new-\d+\/fields$/),
    expect.stringMatching(/^\/api\/contacts\/new-\d+$/)
  ]);
  expect(sent[2]?.body).toEqual({ notes: 'Bor i Oslo' });
});

test('without a profile it says how to use the extension; without names it says how to get the family', async ({
  page
}) => {
  await fakeImport(page);
  await page.goto('/contacts/import');
  await expect(page.getByText('Ingen profil å hente')).toBeVisible(FIRST);

  await page.goto('about:blank');
  await page.goto(
    '/contacts/import' + hashOf({ ...OLA, family: [], family_count: 11, birthday: null })
  );
  await expect(page.getByText(/11 familiemedlemmer på Facebook/)).toBeVisible(FIRST);
  await expect(page.getByText(/Åpne «Familiemedlemmer» på Facebook/)).toBeVisible();
});

test('1881: the hit with the phone of someone you have is picked, and its address is added', async ({
  page
}) => {
  const sent = await fakeImport(page);
  await page.setViewportSize({ width: 1000, height: 1000 });
  const hits = {
    v: 1,
    kind: 'directory',
    source: '1881',
    url: 'https://www.1881.no/?query=marte+haugen',
    query: 'marte haugen',
    hits: [
      {
        name: 'Marte Haugen',
        address: { street: 'Storgata 1', postal_code: '0155', city: 'Oslo' },
        phones: ['998 87 766'],
        url: 'https://www.1881.no/person/oslo/marte-haugen_1/'
      },
      {
        name: 'Marte Haugen',
        address: { street: 'Fjellveien 3', postal_code: '7020', city: 'Trondheim' },
        phones: ['91234567'],
        url: 'https://www.1881.no/person/trondheim/marte-haugen_2/'
      }
    ]
  };
  await page.goto('/contacts/import' + hashOf(hits));
  const list = page.getByRole('radiogroup', { name: 'Treff på 1881' });
  const second = list.getByRole('radio', { name: /Fjellveien 3/ });
  await expect(second).toHaveAttribute('aria-checked', 'true', FIRST);
  await expect(second.getByText('Samme telefon som Marte Haugen')).toBeVisible();
  await expect(list.getByRole('radio', { name: /Storgata 1/ })).toHaveAttribute(
    'aria-checked',
    'false'
  );

  // Marte has that number already; the address is new and ticked
  const who = page.getByRole('radiogroup', { name: 'Gjelder' });
  await expect(who.getByRole('radio', { name: /^Marte Haugen/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  const box = (name: string) => page.getByRole('checkbox', { name, exact: true });
  await expect(box('Adresse')).toBeChecked();
  await expect(box('Telefon')).toHaveCount(0);
  await expect(page.getByText('Har allerede: Telefon (91234567)')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('profile-import-1881.png'),
    fullPage: true
  });

  await page.getByRole('button', { name: 'Lagre det som er krysset av' }).click();
  await expect(page).toHaveURL(/\/contacts\/p-marte$/, FIRST);
  const writes = sent.map((s) => `${s.method} ${s.path} ${JSON.stringify(s.body)}`);
  expect(writes).toEqual([
    'POST /api/addresses {"contact_uuid":"p-marte","street":"Fjellveien 3","postal_code":"7020","city":"Trondheim"}'
  ]);
});
