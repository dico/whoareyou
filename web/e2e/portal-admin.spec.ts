// Gjesteportal in Innstillinger (household admins): pictures at phone and desktop width, a new
// guest with the people they see, a guest's rights, a share link shown once with its token
// after #, and signing a guest's device out (docs/portal.md «Admin»).
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, desktop: 1440 } as const;

type Sent = { method: string; path: string; body: unknown };

const person = (uuid: string, name: string) => ({ uuid, name, avatar: null });

const GUESTS = [
  {
    uuid: 'g-besta',
    display_name: 'Besta',
    email: 'besta@example.com',
    has_password: true,
    from_link: false,
    is_active: true,
    notifications_enabled: true,
    last_login_at: '2026-12-04T18:00:00.000Z',
    created_at: '2026-10-01T10:00:00.000Z',
    linked_contact: person('p-leif', 'Leif Nordby'),
    contacts: [person('p-ella', 'Ella Nordby'), person('p-ola', 'Ola Nordby')],
    active_sessions: 1,
    rights: { can_post: true, see_wishlists: false, edit_own_wishes: false, see_tree: false }
  },
  {
    uuid: 'g-tante',
    display_name: 'Tante Berit',
    email: null,
    has_password: false,
    from_link: true,
    is_active: false,
    notifications_enabled: false,
    last_login_at: null,
    created_at: '2026-11-01T10:00:00.000Z',
    linked_contact: null,
    contacts: [person('p-ella', 'Ella Nordby')],
    active_sessions: 0,
    rights: { can_post: false, see_wishlists: true, edit_own_wishes: false, see_tree: false }
  }
];

const LINKS = [
  {
    uuid: 'l-tanter',
    label: 'Til tantene',
    expires_at: '2027-03-01T10:00:00.000Z',
    last_used_at: '2026-12-01T10:00:00.000Z',
    created_at: '2026-11-01T10:00:00.000Z',
    guest: { uuid: 'g-tante', name: 'Tante Berit' },
    contacts: [person('p-ella', 'Ella Nordby')]
  },
  {
    uuid: 'l-gammel',
    label: null,
    expires_at: '2026-11-01T10:00:00.000Z',
    last_used_at: null,
    created_at: '2026-10-01T10:00:00.000Z',
    guest: null,
    contacts: [person('p-ola', 'Ola Nordby')]
  }
];

const SESSIONS = [
  {
    uuid: 's-ipad',
    guest: { uuid: 'g-besta', name: 'Besta' },
    device_label: 'Safari på iPad',
    ip_address: '84.212.10.20',
    country_code: 'NO',
    last_activity_at: '2026-12-05T09:00:00.000Z',
    created_at: '2026-11-20T10:00:00.000Z',
    expires_at: '2027-11-20T10:00:00.000Z'
  }
];

/** /api/portal-admin, answering like the server and keeping what is sent. */
async function fakePortalAdmin(page: Page) {
  const guests = structuredClone(GUESTS);
  const links = structuredClone(LINKS);
  const sessions = structuredClone(SESSIONS);
  const sent: Sent[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/api/portal-admin'),
    async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      const path = url.pathname.replace('/api/portal-admin', '');
      if (method !== 'GET') sent.push({ method, path, body: route.request().postDataJSON() });
      if (path === '/settings') return route.fulfill({ json: { enabled: true, available: true } });
      if (path === '/guests' && method === 'GET') return route.fulfill({ json: { guests } });
      if (path === '/guests') return route.fulfill({ status: 201, json: { uuid: 'g-ny' } });
      if (path === '/links' && method === 'GET') return route.fulfill({ json: { links } });
      if (path === '/links') {
        return route.fulfill({
          status: 201,
          json: { uuid: 'l-ny', url: 'http://localhost/portal/s#hemmelig-token' }
        });
      }
      if (path === '/sessions' && method === 'GET') return route.fulfill({ json: { sessions } });
      if (path.startsWith('/sessions/') && method === 'DELETE') {
        sessions.splice(0, sessions.length);
        return route.fulfill({ json: { message: 'Session revoked' } });
      }
      return route.fulfill({ json: { message: 'ok' } });
    }
  );
  return { sent };
}

test.describe('Innstillinger → Gjesteportal', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  });

  for (const [device, width] of Object.entries(WIDTHS)) {
    test(`the page at ${device} width`, async ({ page }) => {
      await fakePortalAdmin(page);
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/settings/portal');
      await expect(page.getByText('Tante Berit', { exact: true })).toBeVisible({
        timeout: 15_000
      });
      await expect(page).toHaveScreenshot(`portal-admin-${device}-light.png`, { fullPage: true });
    });
  }

  test('a new guest is sent with the people they see', async ({ page }) => {
    const { sent } = await fakePortalAdmin(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/settings/portal');
    await page.getByRole('button', { name: 'Ny gjest' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Ny gjest' });
    await sheet.getByRole('textbox', { name: 'Navn' }).fill('Mormor');
    await sheet.getByRole('textbox', { name: 'E-post' }).fill('mormor@example.com');
    await sheet.getByLabel('Passord').fill('kort');
    await sheet.getByRole('button', { name: 'Legg til' }).click();
    await expect(sheet.getByText('Passordet må ha minst 8 tegn')).toBeVisible();
    await sheet.getByLabel('Passord').fill('lang-nok-1');
    await sheet.getByRole('combobox', { name: 'Hvem kan gjesten se' }).fill('ella');
    await page.getByRole('option', { name: 'Ella Nordby' }).click();
    await expect(sheet).toHaveScreenshot('portal-admin-guest-sheet-desktop-light.png');
    await sheet.getByRole('button', { name: 'Legg til' }).click();
    await expect(sheet).toBeHidden();
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/guests',
        body: {
          display_name: 'Mormor',
          email: 'mormor@example.com',
          password: 'lang-nok-1',
          linked_contact_uuid: null,
          contact_uuids: ['p-ella'],
          rights: { can_post: true, see_wishlists: false, edit_own_wishes: false, see_tree: false }
        }
      }
    ]);
  });

  test('«Hva kan gjesten gjøre»: only the rights that changed are sent', async ({ page }) => {
    const { sent } = await fakePortalAdmin(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/settings/portal');
    await page.getByText('Besta', { exact: true }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Endre gjest' });
    const rights = sheet.getByRole('group', { name: 'Hva kan gjesten gjøre' });
    await expect(
      rights.getByRole('switch', { name: 'Skrive innlegg og kommentarer' })
    ).toBeChecked();
    await expect(rights.getByRole('switch', { name: 'Se slektstreet' })).not.toBeChecked();
    await rights.getByRole('switch', { name: 'Se ønskelistene' }).check();
    await rights.getByRole('switch', { name: 'Skrive sine egne ønsker' }).check();
    await sheet.getByRole('button', { name: 'Lagre' }).click();
    await expect(sheet).toBeHidden();
    expect(sent).toEqual([
      {
        method: 'PUT',
        path: '/guests/g-besta',
        body: { rights: { see_wishlists: true, edit_own_wishes: true } }
      }
    ]);
  });

  test('a share link is shown once, with the token after #', async ({ page }) => {
    const { sent } = await fakePortalAdmin(page);
    await page.goto('/settings/portal');
    await page.getByRole('button', { name: 'Ny lenke' }).click();
    const sheet = page.getByRole('dialog', { name: 'Ny delingslenke' });
    await sheet.getByRole('button', { name: 'Lag lenke' }).click();
    await expect(sheet.getByText('Velg minst én person')).toBeVisible();
    await sheet.getByRole('combobox', { name: 'Hvem kan lenken vise' }).fill('ola');
    await page.getByRole('option', { name: 'Ola Nordby' }).click();
    await sheet.getByRole('button', { name: '1 år' }).click();
    await sheet.getByRole('button', { name: 'Lag lenke' }).click();
    await expect(page.getByTestId('portal-link')).toHaveText(
      'http://localhost/portal/s#hemmelig-token'
    );
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/links',
        body: { label: null, contact_uuids: ['p-ola'], expires_days: 365 }
      }
    ]);
  });

  test('a guest’s device is signed out after asking', async ({ page }) => {
    const { sent } = await fakePortalAdmin(page);
    await page.goto('/settings/portal');
    await expect(page.getByText('Safari på iPad · 84.212.10.20 · NO')).toBeVisible();
    await page.getByRole('button', { name: 'Logg ut' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Logg ut' }).click();
    await expect(page.getByText('Ingen gjester er logget inn.')).toBeVisible();
    expect(sent).toEqual([{ method: 'DELETE', path: '/sessions/s-ipad', body: null }]);
  });
});
