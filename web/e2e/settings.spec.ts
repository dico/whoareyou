// Profile and settings with a faked account: pictures on a phone and a desktop, the hub's
// tiles and quick settings, «Logg ut» on Profil, and that changes save at once and apply
// without a reload (language, theme), notification rules and exceptions, two-factor,
// sessions, and AI keys (made, shown once, logged and revoked).
import type { Page } from '@playwright/test';
import { ME, test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, desktop: 1440 } as const;
const at = (iso: string) => new Date(iso).toISOString();

const TYPES = ['birthday', 'anniversary', 'reminder', 'memory', 'family_post', 'family_comment'];
const META: Record<string, string[]> = {
  birthday: ['none', 'favorites', 'all'],
  anniversary: ['none', 'favorites', 'all'],
  reminder: ['none', 'all'],
  memory: ['none', 'all'],
  family_post: ['none', 'family', 'guests', 'both'],
  family_comment: ['none', 'my_posts', 'all_posts']
};
const SCOPE: Record<string, string> = {
  birthday: 'favorites',
  anniversary: 'favorites',
  reminder: 'all',
  memory: 'none',
  family_post: 'both',
  family_comment: 'all_posts'
};

/** A 1×1 PNG, standing in for the QR code. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

type Sent = { method: string; path: string; body: unknown };

/** The account's routes, answering like the server and keeping what is sent. */
async function fakeAccount(page: Page) {
  const sent: Sent[] = [];
  const me: { user: Record<string, unknown>; permissions: Record<string, string> } =
    structuredClone(ME);
  const prefs = TYPES.map((type) => ({
    type,
    scope: SCOPE[type] ?? 'all',
    deliver_app: true,
    deliver_email: false,
    deliver_push: type !== 'memory'
  }));
  const overrides = [
    {
      id: 1,
      type: 'family_post',
      mode: 'never' as string,
      contact_uuid: 'p-lise',
      first_name: 'Lise',
      last_name: 'Aune',
      avatar: null
    }
  ];
  const sessions = [
    {
      uuid: 's-here',
      device_label: 'Chrome på Windows',
      ip_address: '192.168.1.20',
      last_activity_at: at('2026-12-05T11:58:00+01:00'),
      created_at: at('2026-11-01T09:00:00+01:00'),
      is_current: true,
      country_code: 'NO'
    },
    {
      uuid: 's-phone',
      device_label: 'Safari på iPhone',
      ip_address: '84.212.10.4',
      last_activity_at: at('2026-12-04T21:10:00+01:00'),
      created_at: at('2026-10-12T18:00:00+02:00'),
      is_current: false,
      country_code: 'NO'
    }
  ];
  const token = (uuid: string, name: string, extra: object = {}) => ({
    uuid,
    name,
    scope: 'read',
    token_prefix: 'way_Ab12Cd',
    status: 'active',
    expires_at: at('2026-12-05T16:00:00+01:00'),
    revoked_at: null,
    last_used_at: null,
    last_used_ip: null,
    request_count: 0,
    created_at: at('2026-12-05T12:00:00+01:00'),
    ...extra
  });
  const tokens = [
    token('t-1', 'Claude Code', {
      scope: 'write',
      last_used_at: at('2026-12-05T11:40:00+01:00'),
      request_count: 14
    }),
    token('t-2', 'Rydding i adresser', {
      status: 'expired',
      expires_at: at('2026-12-01T10:00:00+01:00')
    })
  ];
  let twoFactor = false;

  await page.route(
    (url) =>
      /^\/api\/(auth\/|notifications\/(prefs|overrides)|api-tokens)/.test(url.pathname) &&
      url.pathname !== '/api/auth/refresh',
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace(/^\/api/, '');
      const method = request.method();
      const body: unknown = request.postData() ? request.postDataJSON() : undefined;
      if (method !== 'GET') sent.push({ method, path, body });
      const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });

      if (path === '/auth/me') return json(me);
      if (path === '/auth/profile' && method === 'PUT') {
        Object.assign(me.user, body);
        return json({ user: { ...me.user, tenant_name: 'Familien Nordby', tenant_uuid: 't' } });
      }
      if (path === '/auth/language') {
        me.user.language = (body as { language: string }).language;
        return json(body);
      }
      if (path === '/auth/sensitive-mode') {
        const on = (body as { enabled: boolean }).enabled;
        me.user.show_sensitive = on;
        me.user.sensitive_until = on ? at('2026-12-05T16:00:00+01:00') : null;
        return json({ show_sensitive: on, sensitive_until: me.user.sensitive_until });
      }
      if (path === '/auth/my-tenants') {
        return json({
          tenants: [
            { uuid: ME.user.tenant_uuid, name: 'Familien Nordby', role: 'admin' },
            { uuid: 't-haugen', name: 'Haugen-familien', role: 'member' }
          ],
          current_uuid: ME.user.tenant_uuid
        });
      }
      if (path === '/auth/sessions' && method === 'GET') return json({ sessions });
      if (path.startsWith('/auth/sessions')) {
        const uuid = path.split('/')[3];
        const keep = sessions.filter((s) => s.is_current || (uuid && s.uuid !== uuid));
        sessions.splice(0, sessions.length, ...keep);
        return json({ message: 'ok' });
      }
      if (path === '/auth/2fa/status') return json({ enabled: twoFactor });
      if (path === '/auth/2fa/setup') {
        return json({ secret: 'JBSWY3DPEHPK3PXP', qrCode: PIXEL, uri: 'otpauth://totp/x' });
      }
      if (path === '/auth/2fa/enable') {
        twoFactor = true;
        return json({
          enabled: true,
          backupCodes: ['a1b2c3d4', 'e5f6a7b8', 'c9d0e1f2', 'a3b4c5d6']
        });
      }
      if (path === '/auth/passkeys') {
        return json({
          passkeys: [
            {
              id: 3,
              credential_id: 'cred-1',
              device_name: 'iPhone',
              last_used_at: at('2026-12-03T08:00:00+01:00'),
              created_at: at('2026-09-14T12:00:00+02:00')
            }
          ]
        });
      }
      if (path === '/notifications/prefs') return json({ prefs, meta: META });
      if (path.startsWith('/notifications/prefs/')) {
        const pref = prefs.find((p) => p.type === path.split('/').pop());
        if (pref) Object.assign(pref, body);
        return json({ pref });
      }
      if (path === '/notifications/overrides' && method === 'GET') return json({ overrides });
      if (path === '/notifications/overrides' && method === 'POST') {
        const input = body as { contact_uuid: string; type: string; mode: string };
        overrides.push({
          id: overrides.length + 10,
          type: input.type,
          mode: input.mode,
          contact_uuid: input.contact_uuid,
          first_name: 'Jonas',
          last_name: 'Berg',
          avatar: null
        });
        return json({ id: overrides.length + 10 }, 201);
      }
      if (path === '/api-tokens' && method === 'GET') {
        return json({ tokens, lifetimes: [1, 4, 24, 168], scopes: ['read', 'write'] });
      }
      if (path === '/api-tokens' && method === 'POST') {
        const input = body as { name: string; scope: string };
        const created = token('t-new', input.name, { scope: input.scope });
        tokens.unshift(created);
        return json({ ...created, token: 'way_secretTokenShownOnce1234567890' }, 201);
      }
      if (path.endsWith('/revoke')) {
        const found = tokens.find((t) => t.uuid === path.split('/')[2]);
        if (found) found.status = 'revoked';
        return json({ success: true });
      }
      if (path.endsWith('/activity')) {
        return json({
          activity: [
            {
              action: 'api_token.read',
              details: { token: 'Claude Code', method: 'GET', path: '/api/contacts', status: 200 },
              ip_address: '10.0.0.5',
              created_at: at('2026-12-05T11:40:00+01:00')
            },
            {
              action: 'api_token.create',
              details: { name: 'Claude Code', scope: 'write', hours: 4 },
              ip_address: '10.0.0.5',
              created_at: at('2026-12-05T11:00:00+01:00')
            }
          ]
        });
      }
      return json({ error: 'Not found', code: 'not_found' }, 404);
    }
  );
  return { sent, me };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

const PAGES = {
  hub: { path: '/settings', ready: 'Eksporter data' },
  profile: { path: '/profile', ready: 'Haugen-familien' },
  notifications: { path: '/settings/notifications', ready: 'Lise Aune' },
  security: { path: '/settings/security', ready: 'Safari på iPhone' },
  ai: { path: '/settings/ai-access', ready: 'Rydding i adresser' }
} as const;

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });
    for (const [name, { path, ready }] of Object.entries(PAGES)) {
      for (const [device, width] of Object.entries(WIDTHS)) {
        if (theme === 'dark' && (device === 'phone' || name === 'security' || name === 'ai')) {
          continue;
        }
        test(`${name} at ${device} width`, async ({ page }) => {
          await fakeAccount(page);
          await page.setViewportSize({ width, height: 900 });
          await page.goto(path);
          // The first visit compiles the page in Vite, which can take a while.
          await expect(page.getByText(ready).first()).toBeVisible({ timeout: 15_000 });
          await expect(page).toHaveScreenshot(`settings-${name}-${device}-${theme}.png`, {
            fullPage: true
          });
        });
      }
    }
  });
}

test('the hub has a tile per section, and no way to v1 any more', async ({ page }) => {
  await fakeAccount(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/settings');
  const tiles = page.getByRole('navigation', { name: 'Innstillinger' }).getByRole('link');
  await expect(tiles).toHaveText([
    /Profil/,
    /Varsler/,
    /Sikkerhet/,
    /Infoskjerm/,
    /Chrome-utvidelse/,
    /AI-tilgang/,
    /Husstand og medlemmer/,
    /Gjesteportal/,
    /Kretser/,
    /Merkelapper/,
    /Papirkurv/,
    /Opprydding/,
    /Eksporter data/
  ]);
  // «Logg ut» is on Profil, not here
  await expect(page.getByRole('button', { name: 'Logg ut' })).toHaveCount(0);
  // «Eksporter data» says «sikkerhetskopi», so match the start
  await tiles.filter({ hasText: /^\s*Sikkerhet/ }).click();
  await expect(page).toHaveURL(/\/settings\/security$/);
});

test('a member gets no AI keys or administration on the hub', async ({ page }) => {
  const { me } = await fakeAccount(page);
  me.user.role = 'member';
  // A member's defaults: labels, but not circles, the bin or export (permissions.ts)
  me.permissions = {
    ...me.permissions,
    'circles.manage': 'none',
    export: 'none',
    cleanup: 'none'
  };
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/settings');
  const tiles = page.getByRole('navigation', { name: 'Innstillinger' }).getByRole('link');
  await expect(tiles).toHaveText([
    /Profil/,
    /Varsler/,
    /Sikkerhet/,
    /Infoskjerm/,
    /Chrome-utvidelse/,
    /Merkelapper/
  ]);
});

test('a system admin who is limited here gets nothing of the household’s', async ({ page }) => {
  const { me } = await fakeAccount(page);
  me.user.role = 'limited';
  me.user.is_system_admin = true;
  me.permissions = Object.fromEntries(Object.keys(me.permissions).map((k) => [k, 'none']));
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/settings');
  const tiles = page.getByRole('navigation', { name: 'Innstillinger' }).getByRole('link');
  // Only system administration, which is not the household's
  await expect(tiles).toHaveText([
    /Profil/,
    /Varsler/,
    /Sikkerhet/,
    /Infoskjerm/,
    /Chrome-utvidelse/,
    /Systemadministrasjon/
  ]);
});

test('quick settings on the hub change theme and language at once', async ({ page }) => {
  const { sent } = await fakeAccount(page);
  await page.goto('/settings');
  const quick = page.getByRole('region', { name: 'Hurtiginnstillinger' });
  await quick.getByRole('button', { name: 'Mørk' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await quick.getByRole('combobox', { name: 'Språk' }).selectOption('en');
  await expect(page.getByRole('heading', { name: 'Quick settings' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Security/ })).toBeVisible();
  expect(sent).toContainEqual({
    method: 'PATCH',
    path: '/auth/language',
    body: { language: 'en' }
  });
});

test('«Logg ut» is at the top of Profil on a phone, and signs out', async ({ page }) => {
  const { sent } = await fakeAccount(page);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/profile');
  const logOut = page.getByRole('button', { name: 'Logg ut' });
  await expect(logOut).toBeInViewport();
  await logOut.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Logg inn' })).toBeVisible();
  expect(sent.map((s) => s.path)).toContain('/auth/logout');
});

test('the name saves at once, and the language changes without a reload', async ({ page }) => {
  const { sent } = await fakeAccount(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Rediger profil' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rediger profil' });
  await sheet.getByLabel('Fornavn').fill('Karianne');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Karianne Nordby' })).toBeVisible();
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/profile',
    body: { first_name: 'Karianne', last_name: 'Nordby' }
  });

  await page.getByRole('combobox', { name: 'Språk' }).selectOption('en');
  await expect(page.getByRole('heading', { name: 'Language and appearance' })).toBeVisible();
  expect(sent).toContainEqual({
    method: 'PATCH',
    path: '/auth/language',
    body: { language: 'en' }
  });

  await page.getByRole('button', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a new e-mail asks for the password, and only then', async ({ page }) => {
  const { sent } = await fakeAccount(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Rediger profil' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rediger profil' });
  await expect(sheet.getByLabel('Nåværende passord')).toHaveCount(0);
  await sheet.getByLabel('E-post').fill('ny@example.com');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet.getByText('Må fylles ut')).toBeVisible();
  expect(sent.some((s) => s.path === '/auth/profile')).toBe(false);
  await sheet.getByLabel('Nåværende passord').fill('mitt-passord');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sent.find((s) => s.path === '/auth/profile')?.body).toMatchObject({
    email: 'ny@example.com',
    current_password: 'mitt-passord'
  });
});

test('sensitive content turns on for the chosen time', async ({ page }) => {
  const { sent } = await fakeAccount(page);
  await page.goto('/profile');
  await page
    .getByRole('combobox', { name: 'Hvor lenge når du slår det på' })
    .selectOption('forever');
  await page.getByRole('switch', { name: /Vis sensitivt innhold/ }).check();
  await expect(page.getByText(/Aktivt til/)).toBeVisible();
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/auth/sensitive-mode',
    body: { enabled: true, durationMinutes: 60 * 24 * 365 * 50 }
  });
});

test('notification rules and exceptions save at once', async ({ page }) => {
  const { sent } = await fakeAccount(page);
  await page.goto('/settings/notifications');
  await page.getByRole('combobox', { name: 'Hvem du får varsel om: Bursdag' }).selectOption('all');
  await expect
    .poll(() => sent)
    .toContainEqual({
      method: 'PUT',
      path: '/notifications/prefs/birthday',
      body: { scope: 'all' }
    });

  const channels = page.getByRole('group', { name: 'Hvordan du får varsel: Nytt innlegg' });
  await channels.getByRole('button', { name: 'Push' }).click();
  await expect(channels.getByRole('button', { name: 'Push' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  await expect
    .poll(() => sent)
    .toContainEqual({
      method: 'PUT',
      path: '/notifications/prefs/family_post',
      body: { deliver_push: false }
    });

  await page.getByRole('button', { name: 'Legg til person' }).click();
  await page.getByRole('combobox', { name: 'Velg person' }).fill('Jonas');
  await page.getByRole('option', { name: /Jonas Berg/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Varsler om kontakt' });
  await sheet
    .getByRole('group', { name: 'Bursdag' })
    .getByRole('button', { name: 'Aldri' })
    .click();
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/notifications/overrides',
    body: { contact_uuid: 'p-jonas', type: 'birthday', mode: 'never' }
  });
  await expect(page.getByRole('button', { name: /Jonas Berg/ })).toContainText('Bursdag: aldri');
});

test('two-factor shows the backup codes once, and another device can be signed out', async ({
  page
}) => {
  const { sent } = await fakeAccount(page);
  await page.goto('/settings/security');
  await page.getByRole('button', { name: 'Aktiver 2FA' }).click();
  const sheet = page.getByRole('dialog', { name: 'Aktiver 2FA' });
  await expect(sheet.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
  await sheet.getByLabel('Skriv inn 6-sifret kode fra appen').fill('123456');
  await sheet.getByRole('button', { name: 'Verifiser' }).click();
  await expect(sheet.getByRole('list', { name: 'Reservekoder' })).toContainText('a1b2c3d4');
  await sheet.getByRole('button', { name: 'Jeg har lagret reservekodene' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('2FA er aktivert')).toBeVisible();
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/auth/2fa/enable',
    body: { code: '123456' }
  });

  await page.getByRole('button', { name: 'Avslutt' }).click();
  await expect(page.getByText('Safari på iPhone')).toHaveCount(0);
  expect(sent).toContainEqual({
    method: 'DELETE',
    path: '/auth/sessions/s-phone',
    body: undefined
  });
});

test('an AI key is made, shown once, logged and revoked', async ({ page }) => {
  const { sent } = await fakeAccount(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/settings/ai-access');
  await page.getByRole('button', { name: 'Ny nøkkel' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Ny nøkkel' });
  await sheet.getByLabel('Navn').fill('Agent for gaver');
  await sheet.getByRole('button', { name: 'Lese og skrive' }).click();
  await sheet.getByLabel('Gyldig i').selectOption('24');
  await sheet.getByRole('button', { name: 'Lag nøkkel' }).click();
  const shown = page.getByRole('dialog', { name: 'Nøkkelen er laget' });
  await expect(shown.getByTestId('new-token')).toHaveText('way_secretTokenShownOnce1234567890');
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/api-tokens',
    body: { name: 'Agent for gaver', scope: 'write', hours: 24 }
  });
  await shown.getByRole('button', { name: 'Ferdig' }).click();
  await expect(page.getByText('way_secretTokenShownOnce1234567890')).toHaveCount(0);
  await expect(page.getByText('Agent for gaver')).toBeVisible();

  const claude = page.locator('.wrap').filter({ hasText: 'Claude Code' });
  await claude.getByRole('button', { name: 'Logg' }).click();
  const log = page.getByRole('dialog', { name: 'Logg: Claude Code' });
  await expect(log).toContainText('GET /api/contacts → 200');
  await page.keyboard.press('Escape');

  await claude.getByRole('button', { name: 'Trekk tilbake' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Trekk tilbake' }).click();
  await expect(claude).toContainText('Tilbaketrukket');
  expect(sent).toContainEqual({ method: 'POST', path: '/api-tokens/t-1/revoke', body: {} });
});
