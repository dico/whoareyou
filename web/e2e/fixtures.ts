// A signed-in browser with the API faked, so the tests need no database and give the same
// pictures every time. Each test can add its own routes before navigating.
import { test as base, expect, type Page } from '@playwright/test';
import { PROFILES } from './profiles.ts';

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

/** A family's person list (GET /api/contacts/directory), seen on 5 December 2026. */
function directoryPerson(uuid: string, first_name: string, last_name: string, extra: object = {}) {
  return {
    uuid,
    first_name,
    last_name,
    nickname: null,
    avatar: null,
    birth_day: null,
    birth_month: null,
    birth_year: null,
    deceased_date: null,
    is_favorite: false,
    family: false,
    followed: false,
    context: null,
    groups: [],
    last_mentioned_at: null,
    has_how_we_met: false,
    ...extra
  };
}

const ref = (uuid: string, first_name: string, last_name: string | null = null) => ({
  uuid,
  first_name,
  last_name
});
const CLASS = { uuid: 'g-class', name: '3B, Lilleby skole' };
const TEAM = { uuid: 'g-team', name: 'Byåsen J2018' };
const WORK = { uuid: 'g-work', name: 'Fosen IKT' };

export const DIRECTORY = {
  self_uuid: 'p-kari',
  groups: [
    { ...CLASS, type: 'class', is_followed: false },
    { ...TEAM, type: 'team', is_followed: false },
    { ...WORK, type: 'company', is_followed: false }
  ],
  people: [
    directoryPerson('p-ola', 'Ola', 'Nordby', {
      family: true,
      birth_day: 12,
      birth_month: 12,
      birth_year: 1986,
      context: { kind: 'relation', type: 'spouse' },
      last_mentioned_at: '2026-12-04T18:00:00.000Z',
      has_how_we_met: true
    }),
    directoryPerson('p-ella', 'Ella', 'Nordby', {
      family: true,
      birth_day: 2,
      birth_month: 4,
      birth_year: 2018,
      context: { kind: 'relation', type: 'child' },
      groups: [CLASS.uuid, TEAM.uuid],
      last_mentioned_at: '2026-11-30T12:00:00.000Z'
    }),
    directoryPerson('p-leif', 'Leif', 'Nordby', {
      family: true,
      context: { kind: 'via', type: 'parent', person: ref('p-ola', 'Ola', 'Nordby'), group: null },
      last_mentioned_at: '2026-11-22T12:00:00.000Z'
    }),
    directoryPerson('p-marit', 'Marit', 'Nordby', {
      family: true,
      birth_year: 1925,
      deceased_date: '2015-03-01T23:00:00.000Z',
      context: {
        kind: 'via',
        type: 'grandparent',
        person: ref('p-ola', 'Ola', 'Nordby'),
        group: null
      }
    }),
    directoryPerson('p-marte', 'Marte', 'Haugen', {
      context: {
        kind: 'via',
        type: 'parent',
        person: ref('p-sofie', 'Sofie', 'Haugen'),
        group: CLASS
      },
      last_mentioned_at: '2026-12-04T08:00:00.000Z'
    }),
    directoryPerson('p-sofie', 'Sofie', 'Haugen', {
      context: { kind: 'group', group: CLASS, title: null },
      groups: [CLASS.uuid]
    }),
    directoryPerson('p-lars', 'Lars', 'Ødegård', {
      context: { kind: 'group', group: TEAM, title: 'Trener' },
      groups: [TEAM.uuid],
      last_mentioned_at: '2026-11-21T12:00:00.000Z'
    }),
    directoryPerson('p-lise', 'Lise', 'Aune', {
      context: { kind: 'relation', type: 'colleague' },
      groups: [WORK.uuid],
      has_how_we_met: true,
      last_mentioned_at: '2026-06-15T12:00:00.000Z'
    }),
    directoryPerson('p-mona', 'Mona', 'Strand', {
      is_favorite: true,
      followed: true,
      context: { kind: 'note', text: 'Naboen i Fjordgata 14' },
      has_how_we_met: true,
      last_mentioned_at: '2025-08-10T12:00:00.000Z'
    }),
    directoryPerson('p-jonas', 'Jonas', 'Berg', { birth_day: 9, birth_month: 12 })
  ]
};

type Options = { theme: 'light' | 'dark'; signedIn: boolean };

/**
 * Fakes the API: /auth/me, search and the person list answer, updates to a person succeed,
 * the event stream stays open, the rest is 404.
 */
export async function fakeApi(page: Page) {
  // Each page gets its own copy, so following someone sticks for that test only.
  const directory = structuredClone(DIRECTORY);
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
      if (url.pathname === '/api/contacts/directory') return route.fulfill({ json: directory });
      const profile = /^\/api\/contacts\/([^/]+)\/profile$/.exec(url.pathname);
      if (profile) {
        const found = PROFILES[profile[1] ?? ''];
        return found
          ? route.fulfill({ json: found })
          : route.fulfill({ status: 404, json: { error: 'Contact not found', code: 'not_found' } });
      }
      if (route.request().method() === 'PUT' && url.pathname.startsWith('/api/contacts/')) {
        const body = route.request().postDataJSON() as { is_favorite?: boolean };
        const person = directory.people.find((p) => url.pathname.endsWith(`/${p.uuid}`));
        if (person && body.is_favorite !== undefined) {
          Object.assign(person, { is_favorite: body.is_favorite, followed: body.is_favorite });
        }
        return route.fulfill({ json: { contact: {} } });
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
