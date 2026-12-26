// Systemadministrasjon and the new-password page, with the API faked: pictures of each tab
// and sheet on a phone and a desktop, and what a system admin does (a new household, a new
// password, deleting one, the switches, e-mail, and an IP list that would shut them out),
// that others do not get the tile, and that a password link lets you choose a new one.
import type { Page } from '@playwright/test';
import { ME, test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, desktop: 1440 } as const;
const CLIENT_IP = '84.212.10.4';

type Sent = { method: string; path: string; body: unknown };

const HOUSEHOLDS = [
  {
    uuid: 't-nordby',
    name: 'Familien Nordby',
    portal_enabled: true,
    created_at: '2025-03-01T11:00:00.000Z',
    user_count: 4,
    contact_count: 312,
    yours: true
  },
  {
    uuid: 't-berg',
    name: 'Familien Berg',
    portal_enabled: false,
    created_at: '2026-01-14T11:00:00.000Z',
    user_count: 1,
    contact_count: 1,
    yours: false
  },
  {
    uuid: 't-hansen',
    name: 'Hansen på Fosen',
    portal_enabled: false,
    created_at: '2026-09-30T11:00:00.000Z',
    user_count: 2,
    contact_count: 48,
    yours: false
  }
];

const ACCOUNTS = [
  {
    uuid: 'u-per',
    first_name: 'Per',
    last_name: 'Hansen',
    email: 'per@example.com',
    role: 'admin',
    is_active: true
  },
  {
    uuid: 'u-liv',
    first_name: 'Liv',
    last_name: 'Hansen',
    email: 'liv@example.com',
    role: 'member',
    is_active: true
  },
  {
    uuid: 'u-ole',
    first_name: 'Ole',
    last_name: 'Hansen',
    email: null,
    role: 'limited',
    is_active: false
  }
];

async function fakeSystem(page: Page, { systemAdmin = true } = {}) {
  const sent: Sent[] = [];
  const me = structuredClone(ME);
  me.user.is_system_admin = systemAdmin;
  let households = structuredClone(HOUSEHOLDS);
  const settings = {
    registration_enabled: false,
    password_reset_enabled: true,
    portal_enabled: true
  };
  const mail = {
    configured: true,
    host: 'smtp.example.com',
    port: 587,
    secure: false,
    user: 'whoareyou',
    pass: '••••••••',
    from: 'WhoareYou <noreply@example.com>',
    login_notify: true
  };
  const access = {
    ipgeo_api_key: '',
    login_country_whitelist: '',
    login_ip_whitelist: '',
    client_ip: CLIENT_IP
  };

  await page.route(
    (url) => /^\/api\/(auth\/(me|tenants)$|system\/)/.test(url.pathname),
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^\/api/, '');
      const method = request.method();
      const body = (request.postData() ? request.postDataJSON() : undefined) as Record<
        string,
        unknown
      >;
      if (method !== 'GET') sent.push({ method, path, body });
      const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });
      if (path === '/auth/me') return json(me);
      if (!systemAdmin)
        return json({ error: 'System admin access required', code: 'forbidden' }, 403);

      if (path === '/auth/tenants') return json({ tenants: households });
      if (path === '/system/tenants' && method === 'POST') {
        const b = body as { tenant_name: string; admin_email: string | null };
        households = [
          ...households,
          {
            uuid: 't-new',
            name: b.tenant_name,
            portal_enabled: false,
            created_at: '2026-12-05T11:00:00.000Z',
            user_count: 1,
            contact_count: 0,
            yours: false
          }
        ].sort((a, b) => a.name.localeCompare(b.name));
        return json(
          {
            tenant: { uuid: 't-new', name: b.tenant_name },
            admin: { uuid: 'u-new', email: b.admin_email }
          },
          201
        );
      }
      if (/^\/system\/tenants\/[^/]+\/members$/.test(path)) return json({ members: ACCOUNTS });
      if (/\/reset-password$/.test(path))
        return json({ message: 'ok', admins: ['per@example.com'] });
      const del = /^\/system\/tenants\/([^/]+)\/delete$/.exec(path);
      if (del) {
        if ((body as { admin_password: string }).admin_password !== 'riktig-passord') {
          return json(
            {
              error: 'Invalid password',
              code: 'validation',
              fields: { admin_password: 'Invalid password' }
            },
            400
          );
        }
        households = households.filter((h) => h.uuid !== del[1]);
        return json({ message: 'Tenant deleted' });
      }
      if (path === '/system/settings') {
        if (method === 'PUT') {
          Object.assign(settings, body);
          return json({ message: 'Settings updated' });
        }
        return json(settings);
      }
      if (path === '/system/smtp') {
        if (method === 'PUT') {
          const b = body as Partial<typeof mail>;
          if (b.host === '')
            Object.assign(mail, {
              configured: false,
              host: '',
              user: '',
              pass: '',
              from: '',
              port: 587
            });
          else
            Object.assign(mail, {
              ...b,
              pass: mail.pass,
              configured: Boolean(b.host ?? mail.host)
            });
          return json({ configured: mail.configured, message: 'saved' });
        }
        return json(mail);
      }
      if (path === '/system/smtp/test')
        return json({ ok: true, message: 'sent', sent_to: 'kari@example.com' });
      if (path === '/system/ip-security') {
        if (method === 'PUT') {
          const b = body as { login_ip_whitelist?: string };
          if (
            b.login_ip_whitelist &&
            !b.login_ip_whitelist.includes(CLIENT_IP.split('.').slice(0, 3).join('.'))
          ) {
            const message = `This would shut you out: your address ${CLIENT_IP} is not in the list`;
            return json(
              { error: message, code: 'conflict', fields: { login_ip_whitelist: message } },
              409
            );
          }
          Object.assign(access, body);
          return json({ message: 'IP security settings updated' });
        }
        return json(access);
      }
      if (path === '/system/ip-security/test') {
        return json({
          tested_ip: CLIENT_IP,
          is_local_network: false,
          country_code: 'NO',
          country_name: 'Norway',
          city: 'Trondheim',
          isp: 'Telenor',
          cached: false
        });
      }
      return route.fallback();
    }
  );
  return { sent };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

const TABS = {
  households: { query: '', ready: 'Hansen på Fosen' },
  signIn: { query: '?tab=signIn', ready: 'Åpen registrering' },
  email: { query: '?tab=email', ready: 'Send test-e-post' },
  access: { query: '?tab=access', ready: CLIENT_IP }
} as const;

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });
    for (const [name, { query, ready }] of Object.entries(TABS)) {
      for (const [device, width] of Object.entries(WIDTHS)) {
        test(`${name} at ${device} width`, async ({ page }) => {
          await fakeSystem(page);
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`/settings/system${query}`);
          await expect(page.getByText(ready).first()).toBeVisible({ timeout: 15_000 });
          await expect(page).toHaveScreenshot(`system-${name}-${device}-${theme}.png`, {
            fullPage: true
          });
        });
      }
    }
  });
}

test('the hub shows the tile to a system admin only', async ({ page }) => {
  await fakeSystem(page);
  await page.goto('/settings');
  await page.getByRole('link', { name: /Systemadministrasjon/ }).click();
  await expect(page).toHaveURL(/\/settings\/system$/);
  await expect(page.getByText('Familien Berg', { exact: true })).toBeVisible();
});

test('a household admin who is not a system admin gets no tile, and the page says so', async ({
  page
}) => {
  await fakeSystem(page, { systemAdmin: false });
  await page.goto('/settings');
  await expect(page.getByRole('link', { name: /Husstand og medlemmer/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Systemadministrasjon|Administrasjon/ })).toHaveCount(
    0
  );
  await page.goto('/settings/system');
  await expect(page.getByText('Bare for systemadministratorer')).toBeVisible();
});

test('on a phone a system admin makes a household, gives a new password and deletes one', async ({
  page
}) => {
  const { sent } = await fakeSystem(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings/system');
  const list = page.getByRole('list', { name: 'Husstander' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('listitem').first()).toContainText('4 kontoer · 312 personer');

  // New household, with an admin who can sign in
  await page.getByRole('button', { name: 'Ny husstand' }).click();
  const create = page.getByRole('dialog', { name: 'Ny husstand' });
  await create.getByLabel('Navn på husstanden').fill('Familien Aune');
  await create.getByLabel('Fornavn').fill('Lise');
  await create.getByLabel('Etternavn').fill('Aune');
  await create.getByLabel('E-post').fill('lise@example.com');
  await create.getByRole('button', { name: 'Opprett' }).click();
  await expect(create.getByText('Passordet må ha minst 8 tegn')).toBeVisible();
  await create.getByLabel('Passord').fill('et-godt-passord');
  await expect(page).toHaveScreenshot('system-create-phone-light.png');
  await create.getByRole('button', { name: 'Opprett' }).click();
  await expect(create).toBeHidden();
  await expect(list.getByRole('listitem')).toHaveCount(4);
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/system/tenants',
    body: {
      tenant_name: 'Familien Aune',
      admin_first_name: 'Lise',
      admin_last_name: 'Aune',
      admin_email: 'lise@example.com',
      admin_password: 'et-godt-passord'
    }
  });

  // New password for an account with login
  await page.getByRole('button', { name: 'Mer for Hansen på Fosen' }).click();
  // On a phone the ⋯ menu is a sheet of buttons
  await page.getByRole('button', { name: 'Nytt passord …' }).click();
  const reset = page.getByRole('dialog', { name: 'Nytt passord i «Hansen på Fosen»' });
  await expect(reset.getByLabel('Konto')).toContainText('Per Hansen');
  await expect(reset.getByLabel('Konto').locator('option')).toHaveCount(2);
  await reset.getByLabel('Konto').selectOption('u-liv');
  await reset.getByLabel('Nytt passord').fill('nytt-passord-1');
  await expect(page).toHaveScreenshot('system-password-phone-light.png');
  await reset.getByRole('button', { name: 'Sett nytt passord' }).click();
  await expect(reset).toBeHidden();
  await expect(page.getByText('Liv Hansen har fått nytt passord')).toBeVisible();
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/system/tenants/t-hansen/reset-password',
    body: { user_uuid: 'u-liv', new_password: 'nytt-passord-1' }
  });

  // Your own household cannot be deleted
  await page.getByRole('button', { name: 'Mer for Familien Nordby' }).click();
  await expect(page.getByRole('button', { name: 'Nytt passord …' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Slett husstanden …' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Delete: the name and your password first
  await page.getByRole('button', { name: 'Mer for Familien Berg' }).click();
  await page.getByRole('button', { name: 'Slett husstanden …' }).click();
  const del = page.getByRole('dialog', { name: 'Slette «Familien Berg»?' });
  const confirm = del.getByRole('button', { name: 'Slett for godt' });
  await expect(confirm).toBeDisabled();
  await del.getByLabel('Skriv navnet for å bekrefte').fill('Familien Berg');
  await del.getByLabel('Passordet ditt').fill('feil');
  await expect(page).toHaveScreenshot('system-delete-phone-light.png');
  await confirm.click();
  await expect(del.getByText('Feil passord')).toBeVisible();
  await del.getByLabel('Passordet ditt').fill('riktig-passord');
  await confirm.click();
  await expect(del).toBeHidden();
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list).not.toContainText('Familien Berg');
});

test('switches save at once, and e-mail is tested and saved', async ({ page }) => {
  const { sent } = await fakeSystem(page);
  await page.goto('/settings/system?tab=signIn');
  await page
    .getByRole('switch', { name: 'Åpen registrering' })
    .or(page.getByLabel('Åpen registrering'))
    .check();
  await expect
    .poll(() => sent.at(-1))
    .toEqual({ method: 'PUT', path: '/system/settings', body: { registration_enabled: true } });

  await page.getByRole('link', { name: 'E-post' }).click();
  await page.getByRole('button', { name: 'Send test-e-post' }).click();
  await expect(page.getByText('Test-e-post sendt til kari@example.com')).toBeVisible();
  const save = page.getByRole('button', { name: 'Lagre' });
  await expect(save).toBeDisabled();
  await page.getByRole('textbox', { name: 'Server' }).fill('smtp.domeneshop.no');
  // The saved password does not go to another server: it must be typed again
  await save.click();
  await expect(page.getByText('Ny server: skriv passordet på nytt').first()).toBeVisible();
  expect(sent.map((s) => s.path)).not.toContain('/system/smtp');
  await page.getByLabel(/^Passord/).fill('nytt-passord');
  await save.click();
  await expect(page.getByText('E-postoppsettet er lagret')).toBeVisible();
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/system/smtp',
    body: {
      host: 'smtp.domeneshop.no',
      port: 587,
      secure: false,
      user: 'whoareyou',
      pass: 'nytt-passord',
      from: 'WhoareYou <noreply@example.com>'
    }
  });
});

test('an IP list says what will happen, and one without your address is refused', async ({
  page
}) => {
  const { sent } = await fakeSystem(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/settings/system?tab=access');
  await page.getByRole('switch', { name: /^Bare disse adressene/ }).check();
  await page.getByRole('textbox', { name: 'Adresser og nett' }).fill('10.0.0.0/8');
  await page.getByRole('button', { name: 'Lagre' }).click();
  const ask = page
    .getByRole('alertdialog')
    .or(page.getByRole('dialog', { name: 'Begrense hvem som kommer inn?' }));
  await expect(ask).toContainText('Bare 10.0.0.0/8 kommer inn i appen.');
  await expect(page).toHaveScreenshot('system-access-confirm-desktop-light.png');
  await ask.getByRole('button', { name: 'Lagre' }).click();
  await expect(
    page.getByText(`Din adresse (${CLIENT_IP}) er ikke med, så du ville stengt deg selv ute`)
  ).toBeVisible();
  await expect(page).toHaveScreenshot('system-access-refused-desktop-light.png', {
    fullPage: true
  });

  await page.getByRole('button', { name: 'Mitt nett (84.212.10.0/24)' }).click();
  await expect(page.getByRole('textbox', { name: 'Adresser og nett' })).toHaveValue(
    '10.0.0.0/8, 84.212.10.0/24'
  );
  await page.getByRole('button', { name: 'Lagre' }).click();
  await ask.getByRole('button', { name: 'Lagre' }).click();
  await expect(page.getByText('Tilgangen er lagret')).toBeVisible();
  expect(sent.at(-1)).toEqual({
    method: 'PUT',
    path: '/system/ip-security',
    body: {
      login_ip_whitelist: '10.0.0.0/8, 84.212.10.0/24',
      login_country_whitelist: '',
      ipgeo_api_key: ''
    }
  });
});

test('countries are picked by name, and the key is tested', async ({ page }) => {
  await fakeSystem(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/settings/system?tab=access');
  await page.getByRole('switch', { name: /^Bare disse landene/ }).check();
  await expect(page.getByText('Uten nøkkel slipper ingen inn')).toBeVisible();
  await page.getByRole('combobox', { name: 'Land' }).fill('sver');
  await page.getByRole('option', { name: /Sverige/ }).click();
  await page.getByRole('combobox', { name: 'Land' }).fill('norg');
  await page.getByRole('option', { name: /Norge/ }).click();
  await page.getByLabel('API-nøkkel (ipgeolocation.io)').fill('abc123');
  await page.getByRole('button', { name: 'Test' }).click();
  await expect(page.getByText(`Nøkkelen virker: ${CLIENT_IP} er i Norge`)).toBeVisible();
  await expect(page).toHaveScreenshot('system-access-countries-desktop-light.png', {
    fullPage: true
  });
});

test.describe('the link from «Glemt passordet?»', () => {
  test.use({ signedIn: false });

  async function fakeReset(page: Page) {
    const sent: unknown[] = [];
    await page.route('**/api/auth/reset-password', async (route) => {
      const body = route.request().postDataJSON() as { token: string };
      sent.push(body);
      if (body.token !== 'god-lenke') {
        return route.fulfill({
          status: 400,
          json: {
            error: 'Invalid or expired reset link',
            code: 'bad_request',
            fields: { token: 'Invalid or expired reset link' }
          }
        });
      }
      return route.fulfill({ json: { message: 'Password has been reset. You can now log in.' } });
    });
    return sent;
  }

  for (const [device, width] of Object.entries(WIDTHS)) {
    test(`chooses a new password at ${device} width`, async ({ page }) => {
      const sent = await fakeReset(page);
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/reset-password#god-lenke');
      await expect(page.getByRole('heading', { name: 'Velg nytt passord' })).toBeVisible({
        timeout: 15_000
      });
      await page.getByLabel('Nytt passord').fill('et-nytt-passord');
      await page.getByLabel('Gjenta passordet').fill('et-annet-passord');
      await page.getByRole('button', { name: 'Lagre passordet' }).click();
      await expect(page.getByText('Passordene er ikke like')).toBeVisible();
      await expect(page).toHaveScreenshot(`reset-password-${device}-light.png`);
      await page.getByLabel('Gjenta passordet').fill('et-nytt-passord');
      await page.getByRole('button', { name: 'Lagre passordet' }).click();
      await expect(page.getByRole('heading', { name: 'Passordet er byttet' })).toBeVisible();
      if (device === 'phone')
        await expect(page).toHaveScreenshot('reset-password-done-phone-light.png');
      expect(sent).toEqual([{ token: 'god-lenke', password: 'et-nytt-passord' }]);
      await page.getByRole('link', { name: 'Logg inn' }).click();
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test('a used link says what to do', async ({ page }) => {
    await fakeReset(page);
    await page.setViewportSize({ width: WIDTHS.phone, height: 800 });
    await page.goto('/reset-password#brukt');
    await page.getByLabel('Nytt passord').fill('et-nytt-passord');
    await page.getByLabel('Gjenta passordet').fill('et-nytt-passord');
    await page.getByRole('button', { name: 'Lagre passordet' }).click();
    await expect(page.getByRole('heading', { name: 'Lenken virker ikke' })).toBeVisible();
    await expect(page).toHaveScreenshot('reset-password-bad-phone-light.png');
  });
});
