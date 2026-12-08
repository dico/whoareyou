// A signed-in browser with the API faked, so the tests need no database and give the same
// pictures every time. Each test can add its own routes before navigating.
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { GROUP_DIRECTORY } from './groups.ts';
import { MEMORIES, TIMELINE, fakePosts } from './posts.ts';
import { PROFILES, basicProfile } from './profiles.ts';
import { GRAPH, RELATIONSHIP_TYPES } from './tree.ts';

/** Kinds of contact info (GET /api/contacts/field-types/list), as v1's migrations make them. */
const FIELD_TYPES = (
  [
    ['phone', 'tel:'],
    ['email', 'mailto:'],
    ['website', null],
    ['facebook', null],
    ['instagram', 'https://instagram.com/'],
    ['linkedin', null],
    ['x', null]
  ] as const
).map(([name, protocol], i) => ({ id: i + 1, name, icon: null, protocol, is_system: 1 }));

/** Kinds of life event (GET /api/life-events/types). */
const LIFE_EVENT_TYPES = ['married', 'moved', 'new_job', 'child_born', 'other'].map((name, i) => ({
  id: i + 1,
  name,
  icon: null,
  color: null
}));

/** A token v2 accepts without asking the server (it only reads exp). */
const payload = Buffer.from(JSON.stringify({ userId: 1, exp: 4102444800 })).toString('base64url');
export const FAKE_TOKEN = `e30.${payload}.sig`;

/**
 * Browsers (all their tabs) with the session cookie: the faked POST /api/auth/refresh gives
 * them FAKE_TOKEN, the others a 401. v2 keeps the access token in memory and asks on every
 * page load, so this is what «signed in» means to a test.
 */
const withCookie = new WeakSet<BrowserContext>();

export function setSignedIn(context: BrowserContext, on: boolean): void {
  if (on) withCookie.add(context);
  else withCookie.delete(context);
}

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
  },
  // An admin may do everything (shared/contracts/src/permissions.ts, ADMIN_PERMISSIONS)
  permissions: {
    'contacts.create': 'all',
    'contacts.edit': 'all',
    'contacts.delete': 'all',
    'posts.delete': 'all',
    'gifts.delete': 'all',
    'groups.delete': 'all',
    'labels.manage': 'all',
    'circles.manage': 'all',
    export: 'all',
    cleanup: 'all'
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
    labels: [],
    last_mentioned_at: null,
    has_how_we_met: false,
    added_at: null,
    viewed_at: null,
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
  labels: [],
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

type MapPost = (typeof TIMELINE)[number];

/** A photo with a position, from a post (GET /api/posts/map). */
function mapPhoto(
  post: MapPost | undefined,
  index: number,
  [latitude, longitude]: [number, number],
  extra: Partial<MapPost> & { taken_at?: string | null } = {}
) {
  if (!post) throw new Error('mapPhoto: no such post');
  const { taken_at = null, ...fields } = extra;
  const from = { ...post, ...fields };
  const media = post.media[index] ?? {
    id: 9000 + index,
    file_path: `/uploads/posts/cake-${index}.jpg`,
    medium_path: `/uploads/posts/cake-${index}-medium.jpg`,
    thumbnail_path: `/uploads/posts/cake-${index}-thumb.jpg`
  };
  return {
    id: media.id,
    post_uuid: from.uuid,
    latitude,
    longitude,
    file_path: media.file_path,
    medium_path: media.medium_path,
    thumbnail_path: media.thumbnail_path,
    taken_at,
    post_date: from.post_date,
    body: from.body,
    place: from.place,
    about: from.about,
    people: from.people,
    close: from.close
  };
}

const postOf = (uuid: string): MapPost | undefined =>
  [...TIMELINE, ...MEMORIES].find((p) => p.uuid === uuid);
const CABIN: [number, number] = [62.597, 9.699];

/**
 * The map's photo layer: three snow photos taken on one spot by the cabin (a pile that
 * zooming cannot split), a walk on Ladestien in town, and one about Marte (not close).
 */
export const PHOTO_MAP = {
  photos: [
    mapPhoto(postOf('t-snow'), 0, CABIN, { taken_at: '2026-12-04' }),
    mapPhoto(postOf('t-snow'), 1, CABIN, { taken_at: '2026-12-04' }),
    mapPhoto(postOf('t-snow'), 2, CABIN, { taken_at: '2026-12-04' }),
    mapPhoto(postOf('m-meeting'), 0, [63.4262, 10.4451]),
    mapPhoto(postOf('m-fjord'), 0, [63.4448, 10.4462], { taken_at: '2020-12-05' })
  ]
};

type Options = { theme: 'light' | 'dark'; signedIn: boolean };

/** An empty map tile (a clear 1×1 PNG) instead of OpenStreetMap's: the map's colour shows. */
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==',
  'base64'
);

/**
 * Fakes the API: /auth/me, search, the person list, person pages, the family graph and the
 * map's photos answer; new people, relationships and changes to a person are kept for the
 * test; the event stream stays open; the rest is 404.
 */
export async function fakeApi(page: Page) {
  // Each page gets its own copy, so changes stick for that test only.
  const directory = structuredClone(DIRECTORY);
  const graph = structuredClone(GRAPH);
  const edits: Record<string, Record<string, unknown>> = {};
  const addedFields: Record<string, object[]> = {};
  let nextId = 1000;
  const profileOf = (uuid: string) => {
    const inGraph = graph.people.find((p) => p.uuid === uuid);
    const base = PROFILES[uuid] ?? (inGraph ? basicProfile(inGraph) : undefined);
    if (!base) return undefined;
    const profile = structuredClone(base);
    Object.assign(profile.person, edits[uuid]);
    profile.fields = [...((profile.fields as object[]) ?? []), ...(addedFields[uuid] ?? [])];
    return profile;
  };
  // Only the API at the root: Vite serves app modules under /src/lib/api/ too.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/auth/refresh') {
        return withCookie.has(page.context())
          ? route.fulfill({ json: { token: FAKE_TOKEN } })
          : route.fulfill({ status: 401, json: { error: 'Not signed in', code: 'unauthorized' } });
      }
      if (url.pathname === '/api/auth/logout') {
        setSignedIn(page.context(), false);
        return route.fulfill({ json: { message: 'Logged out' } });
      }
      if (url.pathname === '/api/auth/me') return route.fulfill({ json: ME });
      if (url.pathname === '/api/contacts/search/global') {
        const q = url.searchParams.get('q') ?? '';
        return route.fulfill({
          json: q.length >= 2 ? SEARCH : { contacts: [], posts: [], companies: [] }
        });
      }
      if (url.pathname === '/api/contacts/directory') return route.fulfill({ json: directory });
      if (url.pathname === '/api/relationships/graph') return route.fulfill({ json: graph });
      if (url.pathname === '/api/relationships/types') {
        return route.fulfill({ json: RELATIONSHIP_TYPES });
      }
      const method = route.request().method();
      if (method === 'POST' && url.pathname === '/api/contacts') {
        const body = route.request().postDataJSON() as { first_name: string; last_name?: string };
        const uuid = `new-${++nextId}`;
        const contact = { uuid, first_name: body.first_name, last_name: body.last_name ?? null };
        graph.people.push({
          ...contact,
          avatar: null,
          birth_year: null,
          deceased: false,
          death_year: null
        });
        return route.fulfill({ status: 201, json: { contact } });
      }
      if (method === 'POST' && url.pathname === '/api/relationships') {
        const body = route.request().postDataJSON() as {
          contact_uuid: string;
          related_contact_uuid: string;
          type: string;
        };
        const relationship = {
          id: ++nextId,
          a: body.contact_uuid,
          b: body.related_contact_uuid,
          type: body.type,
          category: 'family',
          ended: false
        };
        graph.relationships.push(relationship);
        return route.fulfill({ status: 201, json: { relationship } });
      }
      if (url.pathname === '/api/contacts/field-types/list') {
        return route.fulfill({ json: { types: FIELD_TYPES } });
      }
      if (url.pathname === '/api/life-events/types') {
        return route.fulfill({ json: { types: LIFE_EVENT_TYPES } });
      }
      const fieldAdded = /^\/api\/contacts\/([^/]+)\/fields$/.exec(url.pathname);
      if (method === 'POST' && fieldAdded) {
        const uuid = fieldAdded[1] ?? '';
        const body = route.request().postDataJSON() as { field_type_id: number; value: string };
        const type = FIELD_TYPES.find((t) => t.id === body.field_type_id);
        const field = {
          id: ++nextId,
          value: body.value,
          label: null,
          type: type?.name ?? 'other',
          icon: null,
          protocol: type?.protocol ?? null
        };
        (addedFields[uuid] ??= []).push(field);
        return route.fulfill({ status: 201, json: { field } });
      }
      if (method === 'POST' && url.pathname === '/api/life-events') {
        return route.fulfill({ status: 201, json: { uuid: `le-${++nextId}` } });
      }
      if (method === 'POST' && url.pathname === '/api/reminders') {
        return route.fulfill({ status: 201, json: { reminder: { id: ++nextId } } });
      }
      if (/^\/api\/(reminders|life-events)\/[^/]+$/.test(url.pathname)) {
        return route.fulfill({ json: { message: 'Saved' } });
      }
      const profile = /^\/api\/contacts\/([^/]+)\/profile$/.exec(url.pathname);
      if (profile) {
        const found = profileOf(profile[1] ?? '');
        return found
          ? route.fulfill({ json: found })
          : route.fulfill({ status: 404, json: { error: 'Contact not found', code: 'not_found' } });
      }
      if (method === 'PUT' && url.pathname.startsWith('/api/contacts/')) {
        const uuid = url.pathname.split('/').pop() ?? '';
        const body = route.request().postDataJSON() as Record<string, unknown>;
        const person = directory.people.find((p) => p.uuid === uuid);
        if (person && typeof body.is_favorite === 'boolean') {
          Object.assign(person, { is_favorite: body.is_favorite, followed: body.is_favorite });
        }
        edits[uuid] = { ...edits[uuid], ...body };
        const inGraph = graph.people.find((p) => p.uuid === uuid);
        if (inGraph && typeof body.first_name === 'string') inGraph.first_name = body.first_name;
        const saved = profileOf(uuid)?.person ?? {};
        return route.fulfill({
          json: {
            contact: {
              uuid,
              first_name: '',
              last_name: null,
              nickname: null,
              birth_day: null,
              birth_month: null,
              birth_year: null,
              how_we_met: null,
              notes: null,
              is_favorite: false,
              visibility: 'shared',
              ...saved,
              created_at: '2026-01-01T12:00:00.000Z',
              updated_at: '2026-12-05T12:00:00.000Z'
            }
          }
        });
      }
      // The map's photos and the post a photo opens (other post routes: ./posts.ts)
      if (url.pathname === '/api/posts/map') return route.fulfill({ json: PHOTO_MAP });
      // The group pickers (a group's parent, «Legg til i gruppe», «Flytt til en gruppe»)
      if (url.pathname === '/api/companies/directory')
        return route.fulfill({ json: GROUP_DIRECTORY });
      const view = /^\/api\/posts\/([^/]+)\/view$/.exec(url.pathname);
      if (view) {
        const found = postOf(view[1] ?? '');
        return found
          ? route.fulfill({ json: { post: found } })
          : route.fulfill({ status: 404, json: { error: 'Post not found', code: 'not_found' } });
      }
      if (url.pathname === '/api/events') return; // left hanging: an open stream
      return route.fulfill({ status: 404, json: { error: 'Not found', code: 'not_found' } });
    }
  );
  // Hjem, Minner and the Tidslinje tab (./posts.ts)
  await fakePosts(page);
}

export const test = base.extend<Options>({
  theme: ['light', { option: true }],
  signedIn: [true, { option: true }],
  page: async ({ page, theme, signedIn }, use) => {
    await page.addInitScript(
      ({ theme }) => {
        localStorage.setItem('way2-theme', theme);
        localStorage.setItem('locale', 'nb');
      },
      { theme }
    );
    // Anything the Content-Security-Policy blocks fails the test. Only the built app has the
    // policy (web/vite.config.ts), so this matters in `isolated-test.sh … e2e-built`.
    const blocked: string[] = [];
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) =>
        console.error(
          `CSP blocked: ${e.effectiveDirective} ${e.blockedURI || '(inline)'} at ${e.sourceFile}:${e.lineNumber}`
        )
      );
    });
    page.on('console', (message) => {
      if (message.text().startsWith('CSP blocked: ')) blocked.push(message.text());
    });
    setSignedIn(page.context(), signedIn);
    // Maps get empty tiles: no network, and the same pictures every time.
    await page.route(/tile\.openstreetmap\.org/, (route) =>
      route.fulfill({ contentType: 'image/png', body: TILE })
    );
    await fakeApi(page);
    await use(page);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    expect(blocked, 'Content-Security-Policy violations').toEqual([]);
  }
});

export { expect };
