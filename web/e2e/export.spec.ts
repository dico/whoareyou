// Eksport under Innstillinger (admins), with v1's export routes faked: pictures at phone and
// desktop width; the data downloaded without encryption; a full backup followed to the end
// and fetched; encryption turned off and on again with the password typed twice; and a
// member seeing none of it.
import type { Page } from '@playwright/test';
import { ME, test, expect } from './fixtures.ts';

const WIDTHS = [
  ['phone', 390],
  ['desktop', 1440]
] as const;

type Sent = { method: string; path: string; query: string; body: unknown };

/** v1's /api/export routes, in memory: the password, the log and one full backup's progress. */
async function fakeExport(page: Page) {
  const state = { configured: true, polls: 0 };
  const sent: Sent[] = [];
  const logs = [
    {
      export_type: 'full',
      status: 'downloaded',
      encrypted: 1,
      ip_address: '84.212.10.4',
      country_code: 'NO',
      filename: 'whoareyou-full-export-2026-12-01.zip.enc',
      file_size: 734_003_200,
      created_at: '2026-12-01T18:42:00.000Z',
      user_first: 'Kari',
      user_last: 'Nordby'
    },
    {
      export_type: 'data',
      status: 'downloaded',
      encrypted: 1,
      ip_address: '84.212.10.4',
      country_code: 'NO',
      filename: 'whoareyou-export-2026-11-15.zip.enc',
      file_size: 2_516_582,
      created_at: '2026-11-15T07:10:00.000Z',
      user_first: 'Ola',
      user_last: 'Nordby'
    },
    {
      export_type: 'full',
      status: 'failed',
      encrypted: 0,
      ip_address: '10.0.0.12',
      country_code: null,
      filename: null,
      file_size: null,
      created_at: '2026-10-02T19:03:00.000Z',
      user_first: 'Kari',
      user_last: 'Nordby'
    }
  ];
  const zip = (name: string) => ({
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${name}"`
    },
    body: Buffer.from('PK\u0005\u0006' + '\u0000'.repeat(18), 'binary')
  });

  await page.route('**/api/export/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const body = method === 'GET' ? null : (request.postDataJSON() as unknown);
    sent.push({ method, path: url.pathname, query: url.search, body });

    if (url.pathname === '/api/export/encryption') {
      if (method === 'PUT') state.configured = (body as { password: string }).password !== '';
      return route.fulfill({ json: { configured: state.configured } });
    }
    if (url.pathname === '/api/export/log') return route.fulfill({ json: { logs } });
    if (url.pathname === '/api/export/data') {
      const encrypted = state.configured && url.searchParams.get('skip_encryption') !== 'true';
      return route.fulfill(zip(`whoareyou-export-2026-12-05.${encrypted ? 'zip.enc' : 'zip'}`));
    }
    if (url.pathname === '/api/export/full') {
      state.polls = 0;
      return route.fulfill({ json: { jobId: 'job-1', status: 'running', progress: 0 } });
    }
    if (url.pathname === '/api/export/status/job-1') {
      state.polls += 1;
      const progress = [10, 55][state.polls - 1] ?? 100;
      return route.fulfill({
        json: { status: progress === 100 ? 'complete' : 'running', progress, encrypted: true }
      });
    }
    if (url.pathname === '/api/export/download/job-1') {
      return route.fulfill(zip('whoareyou-full-export-2026-12-05.zip.enc'));
    }
    return route.fallback();
  });
  return { sent, state };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const [device, width] of WIDTHS) {
  test(`export at ${device} width`, async ({ page }) => {
    await fakeExport(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/v2/settings/export');
    await expect(page.getByText('Ola Nordby', { exact: false })).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveScreenshot(`settings-export-${device}-light.png`, { fullPage: true });
  });
}

test('the data is downloaded, unencrypted when asked', async ({ page }) => {
  const api = await fakeExport(page);
  await page.goto('/v2/settings/export');

  await page.getByRole('switch', { name: 'Last ned uten kryptering' }).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Last ned', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('whoareyou-export-2026-12-05.zip');
  expect(api.sent).toContainEqual({
    method: 'GET',
    path: '/api/export/data',
    query: '?skip_encryption=true',
    body: null
  });
  await expect(page.getByText('Lastet ned: whoareyou-export-2026-12-05.zip')).toBeVisible();
});

test('a full backup is followed until it is ready, and fetched', async ({ page }) => {
  const api = await fakeExport(page);
  await page.goto('/v2/settings/export');

  await page.getByRole('button', { name: 'Start eksport' }).click();
  await expect(page.getByRole('progressbar', { name: 'Full sikkerhetskopi' })).toBeVisible();
  await expect(page.getByText('Klar til nedlasting')).toBeVisible({ timeout: 15_000 });
  expect(api.sent).toContainEqual({
    method: 'POST',
    path: '/api/export/full',
    query: '',
    body: { skip_encryption: false }
  });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Last ned', exact: true }).last().click();
  expect((await download).suggestedFilename()).toBe('whoareyou-full-export-2026-12-05.zip.enc');
  await expect(
    page.getByText('Lastet ned: whoareyou-full-export-2026-12-05.zip.enc')
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ny eksport' })).toBeVisible();
});

test('encryption is turned off, and on again with the password typed twice', async ({ page }) => {
  const api = await fakeExport(page);
  await page.goto('/v2/settings/export');

  await page.getByRole('button', { name: 'Deaktiver' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Deaktiver' }).click();
  await expect(page.getByText('Eksportene krypteres ikke')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Last ned uten kryptering' })).toBeHidden();
  expect(api.sent).toContainEqual({
    method: 'PUT',
    path: '/api/export/encryption',
    query: '',
    body: { password: '' }
  });

  await page.getByRole('button', { name: 'Aktiver kryptering' }).click();
  const sheet = page.getByRole('dialog', { name: 'Passord for eksportene' });
  await sheet.getByLabel('Passord', { exact: true }).fill('hemmelig-passord');
  await sheet.getByLabel('Gjenta passordet').fill('hemmelig-pasord');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet.getByText('Passordene er ikke like.')).toBeVisible();
  await sheet.getByLabel('Gjenta passordet').fill('hemmelig-passord');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(api.sent).toContainEqual({
    method: 'PUT',
    path: '/api/export/encryption',
    query: '',
    body: { password: 'hemmelig-passord' }
  });
  await expect(page.getByText('Eksportene krypteres', { exact: true })).toBeVisible();
});

test('a member sees no export', async ({ page }) => {
  await fakeExport(page);
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { user: { ...ME.user, role: 'member' } } })
  );
  await page.goto('/v2/settings/export');
  await expect(page.getByText('Bare for administratorer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start eksport' })).toBeHidden();
});
