// «Hent fra Brønnøysund» on a company's page (BrregSheet), with the register's answers faked
// at our own API (GET /api/companies/brreg/…): a search by the group's name, a sub-unit
// picked, one row unticked and the rest saved; an update by the org number already there,
// with a bankrupt unit's warning; and a register that does not answer, in the app's words.
import type { Page } from '@playwright/test';
import type { BrregUnit } from '#contracts';
import { test, expect } from './fixtures.ts';
import { WORK_PAGE } from './groups.ts';

const MAIN: BrregUnit = {
  org_number: '913560825',
  name: 'Fosen IKT AS',
  kind: 'main',
  form: 'Aksjeselskap',
  form_code: 'AS',
  industry: 'Konsulentvirksomhet tilknyttet informasjonsteknologi',
  address: 'Kråkvågveien 1, 7100 Rissa',
  place: 'Rissa',
  website: 'https://fosenikt.no',
  email: 'post@fosenikt.no',
  phone: '72 00 00 00',
  employees: 14,
  founded: '2009-03-02',
  parent: null,
  deleted: null,
  bankrupt: false,
  winding_up: false
};

const SUB: BrregUnit = {
  ...MAIN,
  org_number: '913721047',
  kind: 'sub',
  form: 'Underenhet til næringsdrivende og offentlig forvaltning',
  form_code: 'BEDR',
  address: 'Havnegata 4, 7100 Rissa',
  employees: 9,
  founded: '2012-01-01',
  parent: { org_number: '913560825', name: 'Fosen IKT AS' }
};

const OTHER: BrregUnit = {
  ...MAIN,
  org_number: '974760673',
  name: 'Fosen IKT Holding AS',
  place: 'Trondheim',
  address: 'Kongens gate 1, 7011 Trondheim',
  winding_up: true
};

type Fake = { searches: string[]; lookups: string[]; puts: Record<string, unknown>[] };

/** The company's page with `extra` on the group, and the register's routes. */
async function fakeCompany(
  page: Page,
  extra: Record<string, string | null> = {},
  opts: { down?: boolean; unit?: BrregUnit } = {}
): Promise<Fake> {
  const data = structuredClone(WORK_PAGE);
  Object.assign(data.group, extra);
  const fake: Fake = { searches: [], lookups: [], puts: [] };
  await page.route(
    (url) => url.pathname.startsWith('/api/companies'),
    async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      if (url.pathname === '/api/companies/brreg/search') {
        fake.searches.push(url.searchParams.get('q') ?? '');
        if (opts.down) {
          return route.fulfill({
            status: 502,
            json: { error: 'Brønnøysundregistrene did not answer', code: 'upstream' }
          });
        }
        return route.fulfill({ json: { units: [MAIN, SUB, OTHER] } });
      }
      const unit = /^\/api\/companies\/brreg\/units\/(\d+)$/.exec(url.pathname);
      if (unit) {
        fake.lookups.push(unit[1] ?? '');
        return route.fulfill({ json: opts.unit ?? MAIN });
      }
      if (url.pathname === '/api/companies/g-work/page') return route.fulfill({ json: data });
      if (method === 'PUT' && url.pathname === '/api/companies/g-work') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        fake.puts.push(body);
        Object.assign(data.group, body);
        return route.fulfill({ json: { message: 'Company updated' } });
      }
      return route.fulfill({ json: { groups: [] } });
    }
  );
  return fake;
}

for (const [device, width, height] of [
  ['desktop', 1440, 1000],
  ['phone', 390, 844]
] as const) {
  test(`fetch from Brønnøysund by name: pick a sub-unit, leave one out, save (${device})`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height });
    const fake = await fakeCompany(page);
    await page.goto('/groups/g-work');

    // From the «Om» card, where address and contact info are added
    await page.getByRole('button', { name: 'Hent fra Brønnøysund' }).click();
    const sheet = page.getByRole('dialog', { name: 'Hent fra Brønnøysund' });
    const hits = sheet.getByRole('list', { name: 'Treff i Enhetsregisteret' });
    await expect(hits.getByRole('button')).toHaveCount(3);
    expect(fake.searches).toEqual(['Fosen IKT']);
    await expect(hits.getByRole('button').nth(1)).toContainText('Underenhet av Fosen IKT AS');
    await expect(hits.getByRole('button').nth(2)).toContainText('Under avvikling');
    await page.screenshot({ path: test.info().outputPath(`brreg-search-${device}.png`) });

    await hits.getByRole('button', { name: /Underenhet av Fosen IKT AS/ }).click();
    await expect(sheet.getByText('Havnegata 4, 7100 Rissa')).toBeVisible();
    // The group's own name is kept unless the owner ticks the register's
    await expect(sheet.getByRole('checkbox', { name: 'Navn' })).not.toBeChecked();
    await expect(sheet.getByRole('checkbox', { name: 'Org.nr.' })).toBeChecked();
    await expect(sheet.getByRole('checkbox', { name: 'Adresse' })).toBeChecked();
    await sheet.getByRole('checkbox', { name: 'Telefon' }).uncheck();
    await page.screenshot({ path: test.info().outputPath(`brreg-compare-${device}.png`) });

    await sheet.getByRole('button', { name: 'Lagre' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('Lagret fra Brønnøysund')).toBeVisible();
    expect(fake.puts).toEqual([
      {
        org_number: '913721047',
        address: 'Havnegata 4, 7100 Rissa',
        industry: 'Konsulentvirksomhet tilknyttet informasjonsteknologi',
        website: 'https://fosenikt.no',
        email: 'post@fosenikt.no'
      }
    ]);
    // Now it has an org number: the next time is an update
    await expect(page.getByRole('button', { name: 'Oppdater fra Brønnøysund' })).toBeVisible();
  });
}

test('update from Brønnøysund by the org number: a warning, a change ticked by hand', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const fake = await fakeCompany(
    page,
    {
      org_number: '913560825',
      address: 'Gamle Kråkvågvei 3, 7100 Rissa',
      website: 'http://www.fosenikt.no/',
      phone: '+47 72000000'
    },
    { unit: { ...MAIN, bankrupt: true } }
  );
  await page.goto('/groups/g-work');

  await page.getByRole('button', { name: 'Mer om Fosen IKT' }).click();
  await page.getByRole('menuitem', { name: 'Oppdater fra Brønnøysund' }).click();
  const sheet = page.getByRole('dialog', { name: 'Oppdater fra Brønnøysund' });
  await expect(sheet.getByRole('alert')).toHaveText('Fosen IKT AS er konkurs.');
  expect(fake.lookups).toEqual(['913560825']);
  expect(fake.searches).toEqual([]);
  // The same in other words is not offered again
  await expect(sheet.getByText('Likt fra før: Org.nr., Nettside og Telefon')).toBeVisible();
  const address = sheet.getByRole('checkbox', { name: 'Adresse' });
  await expect(address).not.toBeChecked();
  await expect(
    sheet.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: 'Adresse' }) })
  ).toContainText('Gamle Kråkvågvei 3, 7100 Rissa');
  await address.check();
  await page.screenshot({ path: test.info().outputPath('brreg-update-desktop.png') });

  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(fake.puts).toEqual([
    {
      address: 'Kråkvågveien 1, 7100 Rissa',
      industry: 'Konsulentvirksomhet tilknyttet informasjonsteknologi',
      email: 'post@fosenikt.no'
    }
  ]);
});

test('a register that does not answer is said in the app’s words', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await fakeCompany(page, {}, { down: true });
  await page.goto('/groups/g-work');
  await page.getByRole('button', { name: 'Hent fra Brønnøysund' }).click();
  const sheet = page.getByRole('dialog', { name: 'Hent fra Brønnøysund' });
  await expect(sheet.getByRole('alert')).toHaveText(
    'Kunne ikke søke i Brønnøysund. En tjeneste vi henter fra, svarer ikke nå. Prøv igjen senere.'
  );
});
