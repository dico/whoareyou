// A signed-in browser with the API faked, so the tests need no database and give the same
// pictures every time. Each test can add its own routes before navigating.
import { test as base, expect, type Page } from '@playwright/test';

/** A token v2 accepts without asking the server (it only reads exp). */
const payload = Buffer.from(JSON.stringify({ userId: 1, exp: 4102444800 })).toString('base64url');
export const FAKE_TOKEN = `e30.${payload}.sig`;

export const ME = {
  user: {
    uuid: '00000000-0000-4000-8000-000000000001',
    email: 'kari@example.com',
    first_name: 'Kari',
    last_name: 'Nordby',
    role: 'admin',
    is_system_admin: false,
    language: 'nb',
    avatar: null,
    linked_contact_uuid: null,
    tenant_name: 'Familien Nordby',
    tenant_uuid: '00000000-0000-4000-8000-000000000002',
    show_sensitive: false,
    sensitive_until: null
  }
};

export const SEARCH = {
  contacts: [
    { uuid: 'c1', first_name: 'Jonas', last_name: 'Berg', nickname: null, avatar: null },
    { uuid: 'c2', first_name: 'Jonatan', last_name: 'Lien', nickname: 'Jonte', avatar: null }
  ],
  posts: [
    {
      uuid: 'p1',
      body: 'Jonas lærte å sykle i dag',
      post_date: '2026-05-01T10:00:00.000Z',
      about: { uuid: 'c1', first_name: 'Jonas', last_name: 'Berg' }
    }
  ],
  companies: [
    { uuid: 'g1', name: 'Jonas sitt fotballag', industry: null, type: 'team', logo_path: null }
  ]
};

type Options = { theme: 'light' | 'dark'; signedIn: boolean };

/** Fakes the API: /auth/me and search answer, the event stream stays open, the rest is 404. */
export async function fakeApi(page: Page) {
  // Only the API at the root: Vite serves app modules under /v2/src/lib/api/ too.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/auth/me') return route.fulfill({ json: ME });
      if (url.pathname === '/api/contacts/search/global') {
        const q = url.searchParams.get('q') ?? '';
        return route.fulfill({
          json: q.length >= 2 ? SEARCH : { contacts: [], posts: [], companies: [] }
        });
      }
      if (url.pathname === '/api/events') return; // left hanging: an open stream
      return route.fulfill({ status: 404, json: { error: 'Not found', code: 'not_found' } });
    }
  );
}

export const test = base.extend<Options>({
  theme: ['light', { option: true }],
  signedIn: [true, { option: true }],
  page: async ({ page, theme, signedIn }, use) => {
    await page.addInitScript(
      ({ theme, signedIn, token }) => {
        localStorage.setItem('way2-theme', theme);
        localStorage.setItem('locale', 'nb');
        if (signedIn) {
          localStorage.setItem('token', token);
          localStorage.setItem('refreshToken', 'fake');
        } else {
          localStorage.removeItem('token');
          localStorage.removeItem('refreshToken');
        }
      },
      { theme, signedIn, token: FAKE_TOKEN }
    );
    await fakeApi(page);
    await use(page);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

export { expect };
