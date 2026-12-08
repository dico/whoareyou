// Husstand og medlemmer, household security and the bin, with a faked household: pictures on
// a phone and a desktop, and what an admin does on a phone (rename the household, see
// everyone, invite by link, change a role, turn sign-in off), invitations sent again and
// withdrawn, trusted networks and the household's sessions, people and posts restored or
// deleted for good, and that a member gets none of it.
import type { Page } from '@playwright/test';
import { ME, test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, desktop: 1440 } as const;
const at = (iso: string) => new Date(iso).toISOString();

type Sent = { method: string; path: string; body: unknown };

function member(uuid: string, first_name: string, last_name: string, extra: object = {}) {
  return {
    uuid,
    email: `${first_name.toLowerCase()}@example.com`,
    first_name,
    last_name,
    role: 'member',
    is_active: true,
    is_system_admin: false,
    totp_enabled: false,
    last_login_at: at('2026-12-04T20:15:00+01:00'),
    created_at: at('2025-03-01T12:00:00+01:00'),
    managed_here: true,
    linked_contact_uuid: `c-${uuid}`,
    linked_contact_first_name: first_name,
    linked_contact_last_name: last_name,
    avatar: null,
    invitation: null,
    ...extra
  };
}

const MEMBERS = [
  member(ME.user.uuid, 'Kari', 'Nordby', { role: 'admin', totp_enabled: true }),
  member('m-ola', 'Ola', 'Nordby'),
  member('m-emma', 'Emma', 'Nordby', { email: null, is_active: false, last_login_at: null }),
  member('m-siri', 'Siri', 'Nordby', {
    is_active: false,
    last_login_at: null,
    invitation: {
      status: 'pending',
      expires_at: at('2026-12-12T12:00:00+01:00'),
      sent_at: at('2026-12-05T10:00:00+01:00')
    }
  }),
  member('m-per', 'Per', 'Hansen', {
    is_active: false,
    last_login_at: null,
    invitation: {
      status: 'expired',
      expires_at: at('2026-11-20T12:00:00+01:00'),
      sent_at: at('2026-11-13T12:00:00+01:00')
    }
  }),
  member('m-lise', 'Lise', 'Aune', { managed_here: false }),
  member('m-tor', 'Tor', 'Berg', {
    linked_contact_uuid: null,
    linked_contact_first_name: null,
    linked_contact_last_name: null,
    suggested_contact: { uuid: 'c-tor-berg', first_name: 'Tor', last_name: 'Berg', avatar: null }
  })
];

const SESSIONS = [
  {
    uuid: 's-here',
    device_label: 'Chrome på Windows',
    ip_address: '192.168.1.20',
    last_activity_at: at('2026-12-05T11:58:00+01:00'),
    created_at: at('2026-11-01T09:00:00+01:00'),
    is_current: true,
    country_code: 'NO',
    user: {
      first_name: 'Kari',
      last_name: 'Nordby',
      email: 'kari@example.com',
      avatar: null,
      contact_uuid: 'c-kari'
    }
  },
  {
    uuid: 's-ola',
    device_label: 'Safari på iPhone',
    ip_address: '84.212.10.4',
    last_activity_at: at('2026-12-04T21:10:00+01:00'),
    created_at: at('2026-10-12T18:00:00+02:00'),
    is_current: false,
    country_code: 'NO',
    user: {
      first_name: 'Ola',
      last_name: 'Nordby',
      email: 'ola@example.com',
      avatar: null,
      contact_uuid: 'c-ola'
    }
  }
];

const BIN_PEOPLE = [
  {
    uuid: 'b-glemt',
    first_name: 'Gunnar',
    last_name: 'Glemt',
    deleted_at: at('2026-12-03T18:00:00+01:00'),
    avatar: null
  },
  {
    uuid: 'b-dobbel',
    first_name: 'Kristian',
    last_name: 'Nordby',
    deleted_at: at('2026-11-28T09:30:00+01:00'),
    avatar: null
  }
];
const BIN_POSTS = [
  {
    uuid: 'b-post',
    body: 'Første skoledag for Emma! Sekken var nesten større enn henne.',
    post_date: at('2026-08-17T08:00:00+02:00'),
    deleted_at: at('2026-12-04T22:00:00+01:00'),
    media_count: 3
  },
  {
    uuid: 'b-tom',
    body: null,
    post_date: at('2026-06-01T12:00:00+02:00'),
    deleted_at: at('2026-12-01T10:00:00+01:00'),
    media_count: 1
  }
];

/** The household's routes, answering like the server and keeping what is sent. */
/** What members and limited members may do when nobody has changed it (permissions.ts). */
const DEFAULTS = {
  member: {
    'contacts.create': 'all',
    'contacts.edit': 'all',
    'contacts.delete': 'all',
    'posts.delete': 'all',
    'gifts.delete': 'all',
    'groups.delete': 'all',
    'labels.manage': 'all',
    'circles.manage': 'none',
    export: 'none',
    cleanup: 'none'
  },
  limited: {
    'contacts.create': 'all',
    'contacts.edit': 'all',
    'contacts.delete': 'own',
    'posts.delete': 'own',
    'gifts.delete': 'own',
    'groups.delete': 'none',
    'labels.manage': 'none',
    'circles.manage': 'none',
    export: 'none',
    cleanup: 'none'
  }
} as const;

async function fakeHousehold(page: Page) {
  const sent: Sent[] = [];
  const me: { user: Record<string, unknown>; permissions: Record<string, string> } =
    structuredClone(ME);
  let roles: Record<'member' | 'limited', Record<string, string>> = structuredClone(DEFAULTS);
  const members: Record<string, unknown>[] = structuredClone(MEMBERS);
  let sessions = structuredClone(SESSIONS);
  let people = structuredClone(BIN_PEOPLE);
  let posts = structuredClone(BIN_POSTS);
  let trusted = '192.168.1.0/24';

  await page.route(
    (url) =>
      /^\/api\/(auth\/|contacts\/tools\/|posts\/(trash|restore|permanent))/.test(url.pathname),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace(/^\/api/, '');
      const method = request.method();
      const body: unknown = request.postData() ? request.postDataJSON() : undefined;
      if (method !== 'GET') sent.push({ method, path, body });
      const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });
      const done = (message = 'OK') => json({ message });

      if (path === '/auth/me') return json(me);
      if (path === '/auth/my-tenants') {
        return json({
          tenants: [{ uuid: 't', name: me.user.tenant_name, role: me.user.role }],
          current_uuid: 't'
        });
      }
      if (path === '/auth/tenant' && method === 'PUT') {
        me.user.tenant_name = (body as { name: string }).name.trim();
        return done('Tenant updated');
      }
      if (path === '/auth/members') return json({ members });
      if (path === '/auth/invite' && method === 'POST') {
        const b = body as {
          first_name: string;
          last_name: string;
          email?: string;
          login_enabled?: boolean;
          role?: string;
        };
        const login = b.login_enabled !== false;
        const added = member(`m-new-${members.length}`, b.first_name, b.last_name, {
          email: login ? (b.email ?? null) : null,
          role: b.role ?? 'member',
          is_active: false,
          last_login_at: null,
          invitation: login
            ? {
                status: 'pending',
                expires_at: at('2026-12-12T12:00:00+01:00'),
                sent_at: at('2026-12-05T12:00:00+01:00')
              }
            : null
        });
        members.push(added);
        return json(
          {
            member: {
              uuid: added.uuid,
              email: added.email,
              first_name: added.first_name,
              last_name: added.last_name,
              role: added.role,
              is_active: false
            },
            ...(login
              ? {
                  invite_link: 'https://whoareyou.example/v2/invite#ny-lenke-123',
                  email_sent: true
                }
              : {})
          },
          201
        );
      }
      const invitation = /^\/auth\/members\/([^/]+)\/invitation$/.exec(path);
      if (invitation) {
        const m = members.find((x) => x.uuid === invitation[1]);
        if (!m) return json({ error: 'Invitation not found', code: 'not_found' }, 404);
        if (method === 'DELETE') {
          m.invitation = { ...(m.invitation as object), status: 'revoked' };
          return done('Invitation withdrawn');
        }
        m.invitation = {
          status: 'pending',
          expires_at: null,
          sent_at: at('2026-12-05T12:00:00+01:00')
        };
        return json({
          invite_link: 'https://whoareyou.example/v2/invite#ny-lenke-456',
          email_sent: false,
          expires_at: null
        });
      }
      const edit = /^\/auth\/members\/([^/]+)$/.exec(path);
      if (edit && method === 'PUT') {
        const m = members.find((x) => x.uuid === edit[1]);
        if (!m) return json({ error: 'Member not found', code: 'not_found' }, 404);
        Object.assign(m, body);
        return done('Member updated');
      }
      if (path === '/auth/tenant/security') {
        if (method === 'PUT') {
          const value = (body as { trusted_ip_ranges: string }).trusted_ip_ranges;
          if (value.includes('hjemme')) {
            const message = 'Not an IP address or IPv4 range: hjemme';
            return json(
              { error: message, code: 'validation', fields: { trusted_ip_ranges: message } },
              400
            );
          }
          trusted = value.trim();
          return done();
        }
        return json({ trusted_ip_ranges: trusted });
      }
      if (path === '/auth/permissions') {
        if (method === 'PUT') {
          const b = body as { role: 'member' | 'limited'; action: string; scope: string };
          roles[b.role][b.action] = b.scope;
          return done('Permission updated');
        }
        if (method === 'DELETE') {
          roles = structuredClone(DEFAULTS);
          return done('Permissions reset');
        }
        return json({ roles });
      }
      if (path === '/auth/tenant-sessions') return json({ sessions });
      const session = /^\/auth\/tenant-sessions\/([^/]+)$/.exec(path);
      if (session && method === 'DELETE') {
        sessions = sessions.filter((s) => s.uuid !== session[1]);
        return done();
      }
      if (path === '/contacts/tools/trash') return json({ contacts: people });
      const restored = /^\/contacts\/tools\/(restore|permanent)\/([^/]+)$/.exec(path);
      if (restored) {
        people = people.filter((p) => p.uuid !== restored[2]);
        return done();
      }
      if (path === '/contacts/tools/empty-trash') {
        const n = people.length;
        people = [];
        return done(`${n} contacts permanently deleted`);
      }
      if (path === '/posts/trash') {
        if (method === 'DELETE') {
          posts = [];
          return done();
        }
        return json({ posts });
      }
      const post = /^\/posts\/(restore|permanent)\/([^/]+)$/.exec(path);
      if (post) {
        posts = posts.filter((p) => p.uuid !== post[2]);
        return done();
      }
      return route.fallback();
    }
  );
  return { sent, me, members };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

const PAGES = {
  household: { path: '/v2/settings/household', ready: 'Siri Nordby' },
  security: { path: '/v2/settings/household/security', ready: 'Safari på iPhone' },
  trash: { path: '/v2/settings/trash', ready: 'Gunnar Glemt' },
  roles: { path: '/v2/settings/household/roles', ready: 'Slette innlegg' }
} as const;

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });
    for (const [name, { path, ready }] of Object.entries(PAGES)) {
      for (const [device, width] of Object.entries(WIDTHS)) {
        if (theme === 'dark' && (device === 'phone' || name !== 'household')) continue;
        test(`${name} at ${device} width`, async ({ page }) => {
          await fakeHousehold(page);
          await page.setViewportSize({ width, height: 900 });
          await page.goto(path);
          // The first visit compiles the page in Vite, which can take a while.
          await expect(page.getByText(ready).first()).toBeVisible({ timeout: 15_000 });
          await expect(page).toHaveScreenshot(`household-${name}-${device}-${theme}.png`, {
            fullPage: true
          });
        });
      }
    }
  });
}

test('on a phone an admin renames the household, invites, changes a role and turns sign-in off', async ({
  page
}) => {
  const { sent } = await fakeHousehold(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/settings');
  await page.getByRole('link', { name: /Husstand og medlemmer/ }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/household$/);

  // Everyone is there: with login, without, invited, and from another household.
  const list = page.getByRole('list', { name: 'Medlemmer' });
  await expect(list.getByRole('listitem')).toHaveCount(7);
  await expect(list.getByRole('listitem').filter({ hasText: 'Emma Nordby' })).toContainText(
    'Uten innlogging'
  );
  await expect(list.getByRole('listitem').filter({ hasText: 'Siri Nordby' })).toContainText(
    'Invitert'
  );
  await expect(list.getByRole('listitem').filter({ hasText: 'Per Hansen' })).toContainText(
    'Invitasjonen har utløpt'
  );
  await expect(list.getByRole('listitem').filter({ hasText: 'Lise Aune' })).toContainText(
    'Hjemme i en annen husstand'
  );

  // Rename
  await page.getByRole('button', { name: 'Endre navn' }).click();
  const rename = page.getByRole('dialog', { name: 'Navn på husstanden' });
  await rename.getByLabel('Navn').fill('Nordby-familien');
  await rename.getByRole('button', { name: 'Lagre' }).click();
  await expect(rename).toBeHidden();
  await expect(page.getByText('Nordby-familien').first()).toBeVisible();
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/tenant',
    body: { name: 'Nordby-familien' }
  });

  // Invite by link, for 30 days
  await page.getByRole('button', { name: 'Legg til medlem' }).click();
  const invite = page.getByRole('dialog', { name: 'Legg til medlem' });
  await invite.getByLabel('Fornavn').fill('Ingrid');
  await invite.getByLabel('Etternavn').fill('Nordby');
  await invite.getByLabel('E-post').fill('ingrid@example.com');
  await invite.getByRole('button', { name: '30 dager' }).click();
  await expect(page).toHaveScreenshot('household-invite-phone-light.png');
  await invite.getByRole('button', { name: 'Send invitasjon' }).click();
  const ready = page.getByRole('dialog', { name: 'Invitasjonen er klar' });
  await expect(ready.getByTestId('invite-link')).toHaveText(
    'https://whoareyou.example/v2/invite#ny-lenke-123'
  );
  await expect(ready).toContainText('Vi har sendt en lenke til ingrid@example.com');
  await expect(page).toHaveScreenshot('household-invited-phone-light.png');
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/auth/invite',
    body: {
      first_name: 'Ingrid',
      last_name: 'Nordby',
      login_enabled: true,
      by_link: true,
      email: 'ingrid@example.com',
      role: 'member',
      expires_in_days: 30,
      language: 'nb'
    }
  });
  await ready.getByRole('button', { name: 'Ferdig' }).click();
  await expect(list.getByRole('listitem').filter({ hasText: 'Ingrid Nordby' })).toContainText(
    'Invitert'
  );

  // Make Ola an administrator from the ⋯ menu (a sheet on a phone)
  const ola = list.getByRole('listitem').filter({ hasText: 'Ola Nordby' });
  await ola.getByRole('button', { name: 'Mer for Ola Nordby' }).click();
  await page
    .getByRole('dialog', { name: 'Mer for Ola Nordby' })
    .getByRole('button', { name: 'Gjør til administrator' })
    .click();
  await expect(ola).toContainText('Administrator');
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/members/m-ola',
    body: { role: 'admin' }
  });

  // Turn Ola's sign-in off, after a clear question
  await ola.getByRole('button', { name: 'Mer for Ola Nordby' }).click();
  await page
    .getByRole('dialog', { name: 'Mer for Ola Nordby' })
    .getByRole('button', { name: 'Slå av innlogging' })
    .click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('Slå av innloggingen til Ola Nordby?');
  await confirm.getByRole('button', { name: 'Slå av innlogging' }).click();
  await expect(ola).toContainText('Kan ikke logge inn');
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/members/m-ola',
    body: { is_active: false }
  });
});

test('an expired invitation gets a new link, and a pending one can be withdrawn', async ({
  page
}) => {
  const { sent } = await fakeHousehold(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/settings/household');
  const list = page.getByRole('list', { name: 'Medlemmer' });

  const per = list.getByRole('listitem').filter({ hasText: 'Per Hansen' });
  await per.getByRole('button', { name: 'Mer for Per Hansen' }).click();
  await page.getByRole('menuitem', { name: 'Send ny lenke' }).click();
  const resend = page.getByRole('dialog', { name: 'Ny lenke til Per' });
  await resend.getByRole('button', { name: 'Til den er brukt' }).click();
  await resend.getByRole('button', { name: 'Send invitasjon' }).click();
  const ready = page.getByRole('dialog', { name: 'Invitasjonen er klar' });
  await expect(ready).toContainText('E-posten kunne ikke sendes');
  await expect(ready.getByTestId('invite-link')).toHaveText(
    'https://whoareyou.example/v2/invite#ny-lenke-456'
  );
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/auth/members/m-per/invitation',
    body: { expires_in_days: null, language: 'nb' }
  });
  await ready.getByRole('button', { name: 'Ferdig' }).click();
  await expect(per).toContainText('lenken utløper ikke');

  const siri = list.getByRole('listitem').filter({ hasText: 'Siri Nordby' });
  await siri.getByRole('button', { name: 'Mer for Siri Nordby' }).click();
  await page.getByRole('menuitem', { name: 'Trekk tilbake invitasjonen' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Trekk tilbake invitasjonen' })
    .click();
  await expect(siri).toContainText('Invitasjonen er trukket tilbake');
  expect(sent).toContainEqual({
    method: 'DELETE',
    path: '/auth/members/m-siri/invitation',
    body: undefined
  });
});

test('a member is edited in a sheet, and linked to the person suggested', async ({ page }) => {
  const { sent } = await fakeHousehold(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/settings/household');
  const list = page.getByRole('list', { name: 'Medlemmer' });

  const tor = list.getByRole('listitem').filter({ hasText: 'Tor Berg' });
  await expect(tor).toContainText('Kanskje Tor Berg?');
  await tor.getByRole('button', { name: 'Mer for Tor Berg' }).click();
  await page.getByRole('menuitem', { name: 'Koble til Tor Berg' }).click();
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/members/m-tor',
    body: { linked_contact_uuid: 'c-tor-berg' }
  });

  const ola = list.getByRole('listitem').filter({ hasText: 'Ola Nordby' });
  await ola.getByRole('button', { name: 'Mer for Ola Nordby' }).click();
  await page.getByRole('menuitem', { name: 'Rediger' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rediger Ola Nordby' });
  await sheet.getByLabel('Fornavn').fill('Ola Martin');
  await sheet.getByLabel('Nytt passord').fill('et-nytt-passord-1');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/members/m-ola',
    body: { first_name: 'Ola Martin', password: 'et-nytt-passord-1' }
  });

  // From another household: only the role and the person here.
  const lise = list.getByRole('listitem').filter({ hasText: 'Lise Aune' });
  await lise.getByRole('button', { name: 'Mer for Lise Aune' }).click();
  await page.getByRole('menuitem', { name: 'Rediger' }).click();
  const away = page.getByRole('dialog', { name: 'Rediger Lise Aune' });
  await expect(away).toContainText('endres i husstanden de hører hjemme i');
  await expect(away.getByLabel('Fornavn')).toHaveCount(0);
  await expect(away.getByLabel('Rolle')).toBeVisible();
});

test('trusted networks are checked, and a member is signed out of a device', async ({ page }) => {
  const { sent } = await fakeHousehold(page);
  await page.goto('/v2/settings/household/security');
  const field = page.getByLabel('Adresser og nettverk');
  await expect(field).toHaveValue('192.168.1.0/24');
  await field.fill('192.168.1.0/24, hjemme');
  await page.getByRole('button', { name: 'Lagre' }).click();
  await expect(page.getByText('Not an IP address or IPv4 range: hjemme')).toBeVisible();
  await field.fill('192.168.1.0/24, 10.0.0.5');
  await page.getByRole('button', { name: 'Lagre' }).click();
  await expect(page.getByText('Klarerte nettverk er lagret')).toBeVisible();
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/tenant/security',
    body: { trusted_ip_ranges: '192.168.1.0/24, 10.0.0.5' }
  });

  await expect(page.getByText('Denne enheten')).toBeVisible();
  await page.getByRole('button', { name: 'Logg ut' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Logg ut' }).click();
  await expect(page.getByText('Safari på iPhone')).toHaveCount(0);
  expect(sent).toContainEqual({
    method: 'DELETE',
    path: '/auth/tenant-sessions/s-ola',
    body: undefined
  });
});

test('the bin gives people and posts back, and deletes for good only after asking', async ({
  page
}) => {
  const { sent } = await fakeHousehold(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/settings/trash');
  const gunnar = page.getByRole('listitem').filter({ hasText: 'Gunnar Glemt' });
  await gunnar.getByRole('button', { name: 'Gjenopprett' }).click();
  await expect(page.getByText('Gunnar Glemt er gjenopprettet')).toBeVisible();
  await expect(gunnar).toHaveCount(0);
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/contacts/tools/restore/b-glemt',
    body: {}
  });

  const post = page.getByRole('listitem').filter({ hasText: 'Første skoledag' });
  await expect(post).toContainText('3 bilder');
  await post.getByRole('button', { name: /^Mer for/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Slett for godt' }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('Slette innlegget for godt?');
  await confirm.getByRole('button', { name: 'Avbryt' }).click();
  expect(sent.filter((s) => s.path.startsWith('/posts/permanent'))).toEqual([]);

  await post.getByRole('button', { name: /^Mer for/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Slett for godt' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Slett for godt' }).click();
  await expect(post).toHaveCount(0);
  expect(sent).toContainEqual({
    method: 'DELETE',
    path: '/posts/permanent/b-post',
    body: undefined
  });
});

test('a member gets none of it', async ({ page }) => {
  const { me } = await fakeHousehold(page);
  me.user.role = 'member';
  me.permissions = { ...DEFAULTS.member };
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/settings');
  await expect(page.getByRole('link', { name: /Husstand og medlemmer/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Papirkurv/ })).toHaveCount(0);
  for (const path of [
    '/v2/settings/household',
    '/v2/settings/household/security',
    '/v2/settings/household/roles',
    '/v2/settings/trash'
  ]) {
    await page.goto(path);
    await expect(page.getByText('Bare for administratorer')).toBeVisible();
  }
});

test('an admin makes a child limited, and chooses what limited members may delete', async ({
  page
}) => {
  const { sent } = await fakeHousehold(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/settings/household');

  // Ola becomes limited from the ⋯ menu
  const list = page.getByRole('list', { name: 'Medlemmer' });
  const ola = list.getByRole('listitem').filter({ hasText: 'Ola Nordby' });
  await ola.getByRole('button', { name: 'Mer for Ola Nordby' }).click();
  await page.getByRole('menuitem', { name: 'Gjør til begrenset' }).click();
  await expect(ola).toContainText('Begrenset');
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/members/m-ola',
    body: { role: 'limited' }
  });

  // Roller og tilgang: limited members may not delete posts at all. A check box per role,
  // and «Bare egne» under it where the action has one.
  await page.getByRole('link', { name: /Roller og tilgang/ }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/household\/roles$/);
  const posts = page.locator('[data-role="limited"][data-action="posts.delete"]');
  const allowed = posts.getByRole('checkbox').first();
  const own = posts.getByRole('checkbox', { name: 'Bare egne' });
  await expect(allowed).toBeChecked();
  await expect(own).toBeChecked();
  // Adding is all or nothing, so there is no «Bare egne»
  await expect(
    page.locator('[data-role="limited"][data-action="contacts.create"]').getByRole('checkbox')
  ).toHaveCount(1);
  await allowed.uncheck();
  await expect(page.getByText('Endret fra standard')).toBeVisible();
  await expect(own).toBeDisabled();
  expect(sent).toContainEqual({
    method: 'PUT',
    path: '/auth/permissions',
    body: { role: 'limited', action: 'posts.delete', scope: 'none' }
  });

  // Back to the defaults, after asking
  await page.getByRole('button', { name: 'Tilbakestill' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Tilbakestill' }).click();
  await expect(allowed).toBeChecked();
  await expect(own).toBeChecked();
  expect(sent).toContainEqual({ method: 'DELETE', path: '/auth/permissions', body: undefined });
});

test('v1’s household pages open the same pages in v2', async ({ page }) => {
  await fakeHousehold(page);
  await page.goto('/v2/admin/tenant');
  await expect(page).toHaveURL(/\/v2\/settings\/household$/);
  await page.goto('/v2/admin/trash');
  await expect(page).toHaveURL(/\/v2\/settings\/trash$/);
});
