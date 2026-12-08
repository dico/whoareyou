// v2's own sign-in screen and the invitation page, with the login routes faked: there is no
// «Registrer deg», a wrong password says so, the code from the app signs in and the page comes
// back, a password from an e-mail is swapped first, «Glemt passordet?» sends a link, and an
// invitation link lets the invited member choose a password and come in.
import type { Page } from '@playwright/test';
import { FAKE_TOKEN, test, expect } from './fixtures.ts';

type Sent = { path: string; body: unknown };

const signedIn = (first_name: string, extra: object = {}) => ({
  token: FAKE_TOKEN,
  must_change_password: false,
  user: {
    uuid: `u-${first_name.toLowerCase()}`,
    email: `${first_name.toLowerCase()}@example.com`,
    first_name,
    last_name: 'Nordby',
    role: 'member',
    is_system_admin: false
  },
  ...extra
});

async function fakeSignIn(page: Page) {
  const sent: Sent[] = [];
  await page.route(
    (url) =>
      /^\/api\/(auth\/(login|2fa|change-password|forgot-password|invitation)|system\/)/.test(
        url.pathname
      ),
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^\/api/, '');
      const body = (request.postData() ? request.postDataJSON() : {}) as Record<string, string>;
      if (request.method() !== 'GET') sent.push({ path, body });
      const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });

      // Registration is on here, and v2 still offers none.
      if (path === '/system/registration-status') {
        return json({ enabled: true, password_reset: true });
      }
      if (path === '/auth/login') {
        if (body.email === 'kari@example.com' && body.password === 'riktig-passord') {
          return json({ requires_2fa: true, challengeToken: 'challenge-kari' });
        }
        if (body.email === 'ola@example.com' && body.password === 'fra-eposten') {
          return json(signedIn('Ola', { must_change_password: true }));
        }
        return json({ error: 'Invalid email or password' }, 401);
      }
      if (path === '/auth/2fa/verify') {
        return body.code === '123456' && body.challengeToken === 'challenge-kari'
          ? json(signedIn('Kari'))
          : json({ error: 'Invalid code' }, 401);
      }
      if (path === '/auth/change-password') return json({ message: 'Password changed' });
      if (path === '/auth/forgot-password') {
        return json({
          message: 'If an account with that email exists, a reset link has been sent.'
        });
      }
      if (path === '/auth/invitation') {
        if (body.token === 'ny-lenke') {
          return json({
            status: 'pending',
            household: 'Familien Nordby',
            email: 'ingrid@example.com',
            first_name: 'Ingrid',
            expires_at: '2026-12-12T12:00:00.000Z'
          });
        }
        if (body.token === 'gammel-lenke') {
          return json({
            status: 'expired',
            household: 'Familien Nordby',
            email: null,
            first_name: null,
            expires_at: '2026-12-01T12:00:00.000Z'
          });
        }
        return json({ error: 'Invitation not found', code: 'not_found' }, 404);
      }
      if (path === '/auth/invitation/accept') return json(signedIn('Ingrid'));
      return route.fallback();
    }
  );
  return { sent };
}

test.use({ signedIn: false });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

/** Hjem, signed in (its «Snart» shows on phones and desktops alike). */
const home = (page: Page) => page.getByRole('region', { name: 'Snart' });

for (const [device, width] of Object.entries({ phone: 390, desktop: 1440 })) {
  test(`a signed-out page shows the sign-in screen at ${device} width, with no way to register`, async ({
    page
  }) => {
    await fakeSignIn(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/contacts');
    await expect(page.getByRole('heading', { level: 1, name: 'Logg inn' })).toBeVisible({
      timeout: 15_000
    });
    await expect(page.getByRole('button', { name: 'Glemt passordet?' })).toBeVisible();
    await expect(page.getByText(/Registrer/)).toHaveCount(0);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page).toHaveTitle('Logg inn · WhoareYou');
    await expect(page).toHaveScreenshot(`signin-password-${device}-light.png`, { fullPage: true });
  });
}

test('a wrong password says so; the code from the app signs in and the page comes back', async ({
  page
}) => {
  const { sent } = await fakeSignIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('E-post').fill('kari@example.com');
  await page.getByLabel('Passord', { exact: true }).fill('feil-passord');
  await page.getByRole('button', { name: 'Logg inn', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Feil e-post eller passord');

  await page.getByLabel('Passord', { exact: true }).fill('riktig-passord');
  await page.getByRole('button', { name: 'Logg inn', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kode fra appen' })).toBeVisible();
  await expect(page.getByLabel('Kode', { exact: true })).toBeFocused();
  await expect(page).toHaveScreenshot('signin-code-phone-light.png');
  await page.getByLabel('Kode', { exact: true }).fill('654321');
  await page.getByRole('button', { name: 'Bekreft' }).click();
  await expect(page.getByRole('alert')).toHaveText('Feil kode. Prøv igjen.');
  await page.getByLabel('Kode', { exact: true }).fill('123 456');
  await page.getByRole('button', { name: 'Bekreft' }).click();

  await expect(home(page)).toBeVisible();
  // The access token is kept in memory only (the refresh token is the server's cookie).
  expect(
    await page.evaluate(() => [localStorage.getItem('token'), localStorage.getItem('refreshToken')])
  ).toEqual([null, null]);
  expect(sent.at(-1)).toEqual({
    path: '/auth/2fa/verify',
    body: { challengeToken: 'challenge-kari', code: '123456' }
  });
});

test('tokens left in localStorage from before the cookie are deleted, never sent', async ({
  page
}) => {
  await fakeSignIn(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('token', 'old-access');
    localStorage.setItem('refreshToken', 'old-refresh');
  });
  const refreshes: (string | null)[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/auth/refresh') refreshes.push(request.postData());
  });
  await page.goto('/contacts');
  await expect(page.getByRole('heading', { level: 1, name: 'Logg inn' })).toBeVisible({
    timeout: 15_000
  });
  expect(refreshes.length).toBeGreaterThan(0);
  expect(refreshes.filter(Boolean)).toEqual([]);
  expect(
    await page.evaluate(() => [localStorage.getItem('token'), localStorage.getItem('refreshToken')])
  ).toEqual([null, null]);
});

test('a password that came by e-mail is swapped before going on', async ({ page }) => {
  const { sent } = await fakeSignIn(page);
  await page.goto('/login');
  await page.getByLabel('E-post').fill('ola@example.com');
  await page.getByLabel('Passord', { exact: true }).fill('fra-eposten');
  await page.getByRole('button', { name: 'Logg inn', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Velg ditt eget passord' })).toBeVisible();
  await page.getByLabel('Nytt passord').fill('kort');
  await page.getByRole('button', { name: 'Lagre og fortsett' }).click();
  await expect(page.getByText('Passordet må ha minst 8 tegn')).toBeVisible();
  await page.getByLabel('Nytt passord').fill('olas-eget-passord');
  await page.getByRole('button', { name: 'Lagre og fortsett' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search);
  await expect(home(page)).toBeVisible();
  expect(sent).toContainEqual({
    path: '/auth/change-password',
    body: { current_password: 'fra-eposten', new_password: 'olas-eget-passord' }
  });
});

test('«Glemt passordet?» sends a link', async ({ page }) => {
  const { sent } = await fakeSignIn(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Glemt passordet?' }).click();
  await expect(page.getByRole('heading', { name: 'Glemt passordet' })).toBeVisible();
  await page.getByRole('button', { name: 'Send lenke' }).click();
  await expect(page.getByText('Skriv e-postadressen din', { exact: true })).toBeVisible();
  await page.getByLabel('E-post').fill('kari@example.com');
  await page.getByRole('button', { name: 'Send lenke' }).click();
  await expect(page.getByText(/er lenken på vei/)).toBeVisible();
  expect(sent).toContainEqual({
    path: '/auth/forgot-password',
    body: { email: 'kari@example.com' }
  });
  await page.getByRole('button', { name: 'Tilbake' }).click();
  await expect(page.getByRole('heading', { name: 'Logg inn' })).toBeVisible();
});

test('an invitation link lets the member choose a password and come in', async ({ page }) => {
  const { sent } = await fakeSignIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/invite#ny-lenke');
  await expect(page.getByRole('heading', { name: 'Bli med i Familien Nordby' })).toBeVisible({
    timeout: 15_000
  });
  await expect(page.getByText('Du logger inn med ingrid@example.com')).toBeVisible();
  await expect(page).toHaveTitle('Invitasjon · WhoareYou');
  await expect(page).toHaveScreenshot('signin-invite-phone-light.png', { fullPage: true });

  await page.getByLabel('Velg passord').fill('ingrids-passord');
  await page.getByLabel('Gjenta passordet').fill('ingrids-pasord');
  await page.getByRole('button', { name: 'Bli med' }).click();
  await expect(page.getByText('Passordene er ikke like')).toBeVisible();
  await page.getByLabel('Gjenta passordet').fill('ingrids-passord');
  await page.getByRole('button', { name: 'Bli med' }).click();

  await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search);
  await expect(page.getByText('Velkommen, Ingrid!')).toBeVisible();
  expect(sent).toContainEqual({
    path: '/auth/invitation/accept',
    body: { token: 'ny-lenke', password: 'ingrids-passord' }
  });
  // The token went in a body, never in an address.
  expect(sent.every((s) => !s.path.includes('ny-lenke'))).toBe(true);
});

test('an expired or unknown invitation link says what to do', async ({ page }) => {
  await fakeSignIn(page);
  await page.goto('/invite#gammel-lenke');
  await expect(page.getByRole('heading', { name: 'Invitasjonen har utløpt' })).toBeVisible({
    timeout: 15_000
  });
  await expect(page.getByText('Be den som inviterte deg om å sende en ny lenke.')).toBeVisible();
  // Another link: a new page, not a jump within this one.
  await page.goto('about:blank');
  await page.goto('/invite#ukjent');
  await expect(page.getByRole('heading', { name: 'Fant ikke invitasjonen' })).toBeVisible();
  await page.getByRole('link', { name: 'Til innlogging' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Logg inn' })).toBeVisible();
});
