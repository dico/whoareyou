// Kretser and Merkelapper for the fake API: v1's circle and label routes, kept in memory so
// a change shows on the next read (and in the composer's list of circles), with what was sent
// kept for the test.
import type { Page } from '@playwright/test';
import { ME } from './fixtures.ts';

const KARI = { uuid: ME.user.uuid, first_name: 'Kari', last_name: 'Nordby' };
const OLA = { uuid: 'u-ola', first_name: 'Ola', last_name: 'Nordby' };

/** The household (GET /api/auth/members): Ella has no login, so she cannot be in a circle. */
export const MEMBERS = [
  { ...KARI, email: 'kari@example.com', avatar: null },
  { ...OLA, email: 'ola@example.com', avatar: null },
  { uuid: 'u-ella', first_name: 'Ella', last_name: 'Nordby', email: null, avatar: null }
];

const PEOPLE: Record<string, { first_name: string; last_name: string }> = {
  'p-ola': { first_name: 'Ola', last_name: 'Nordby' },
  'p-leif': { first_name: 'Leif', last_name: 'Nordby' },
  'p-marit': { first_name: 'Marit', last_name: 'Nordby' },
  'p-marte': { first_name: 'Marte', last_name: 'Haugen' },
  'p-sofie': { first_name: 'Sofie', last_name: 'Haugen' },
  'p-lars': { first_name: 'Lars', last_name: 'Ødegård' },
  'p-lise': { first_name: 'Lise', last_name: 'Aune' },
  'p-mona': { first_name: 'Mona', last_name: 'Strand' }
};

type FakeCircle = {
  uuid: string;
  name: string;
  post_count: number;
  members: { uuid: string; first_name: string; last_name: string }[];
};
type FakeLabel = { id: number; name: string; color: string; category: string; people: string[] };
export type Sent = { method: string; path: string; body: unknown };

export async function fakeCirclesAndLabels(page: Page) {
  const circles: FakeCircle[] = [
    { uuid: 'c-parents', name: 'Foreldre', post_count: 4, members: [KARI, OLA] }
  ];
  const labels: FakeLabel[] = [
    { id: 1, name: 'Naboer', color: '#34C759', category: 'group', people: ['p-marte', 'p-sofie'] },
    {
      id: 2,
      name: 'Julekort',
      color: '#FF3B30',
      category: 'group',
      people: ['p-leif', 'p-marit', 'p-mona']
    },
    { id: 3, name: 'Fotball', color: '#007AFF', category: 'interest', people: ['p-lars'] }
  ];
  const sent: Sent[] = [];
  let nextId = 4;

  const labelRow = (l: FakeLabel) => ({
    id: l.id,
    name: l.name,
    color: l.color,
    category: l.category
  });
  const byName = <T extends { name: string }>(list: T[]) =>
    [...list].sort((a, b) => a.name.localeCompare(b.name, 'nb'));

  await page.route(
    (url) =>
      url.pathname.startsWith('/api/circles') ||
      url.pathname.startsWith('/api/labels') ||
      url.pathname === '/api/auth/members' ||
      url.pathname === '/api/companies/import-from-label',
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const method = request.method();
      const body = (method === 'GET' ? null : request.postDataJSON()) as Record<
        string,
        unknown
      > | null;
      if (method !== 'GET') sent.push({ method, path, body });

      if (path === '/api/auth/members') return route.fulfill({ json: { members: MEMBERS } });

      // Circles
      if (path === '/api/circles/mine') {
        const mine = circles.filter((c) => c.members.some((m) => m.uuid === KARI.uuid));
        return route.fulfill({
          json: { circles: byName(mine).map((c) => ({ uuid: c.uuid, name: c.name })) }
        });
      }
      if (path === '/api/circles' && method === 'GET') {
        return route.fulfill({ json: { circles: byName(circles) } });
      }
      const who = (uuids: unknown) =>
        MEMBERS.filter((m) => (uuids as string[]).includes(m.uuid)).map((m) => ({
          uuid: m.uuid,
          first_name: m.first_name,
          last_name: m.last_name
        }));
      if (path === '/api/circles' && method === 'POST' && body) {
        if (circles.some((c) => c.name === body.name)) {
          return route.fulfill({
            status: 409,
            json: { error: 'Circle already exists', code: 'conflict' }
          });
        }
        const circle = {
          uuid: `c-${nextId++}`,
          name: String(body.name),
          post_count: 0,
          members: who(body.user_uuids)
        };
        circles.push(circle);
        return route.fulfill({
          status: 201,
          json: { circle: { uuid: circle.uuid, name: circle.name } }
        });
      }
      const oneCircle = /^\/api\/circles\/([^/]+)$/.exec(path);
      if (oneCircle) {
        const at = circles.findIndex((c) => c.uuid === oneCircle[1]);
        const circle = circles[at];
        if (!circle) return route.fulfill({ status: 404, json: { error: 'Circle not found' } });
        if (method === 'DELETE') circles.splice(at, 1);
        if (method === 'PUT' && body) {
          circle.name = String(body.name);
          circle.members = who(body.user_uuids);
        }
        return route.fulfill({ json: { message: 'ok' } });
      }

      // Labels
      if (path === '/api/labels' && method === 'GET') {
        return route.fulfill({
          json: {
            labels: byName(labels).map((l) => ({ ...labelRow(l), contact_count: l.people.length }))
          }
        });
      }
      if (path === '/api/labels' && method === 'POST' && body) {
        if (labels.some((l) => l.name === body.name)) {
          return route.fulfill({ status: 409, json: { error: 'Label already exists' } });
        }
        const label = {
          id: nextId++,
          name: String(body.name),
          color: String(body.color),
          category: 'group',
          people: []
        };
        labels.push(label);
        return route.fulfill({ status: 201, json: { label: labelRow(label) } });
      }
      const one = /^\/api\/labels\/(\d+)(\/contacts(?:\/batch(?:-remove)?)?)?$/.exec(path);
      const label = labels.find((l) => l.id === Number(one?.[1]));
      if (one && !label) return route.fulfill({ status: 404, json: { error: 'Label not found' } });
      if (one && label) {
        const rest = one[2] ?? '';
        if (rest === '' && method === 'PUT' && body) {
          label.name = String(body.name);
          label.color = String(body.color);
          return route.fulfill({ json: { label: labelRow(label) } });
        }
        if (rest === '' && method === 'DELETE') {
          labels.splice(labels.indexOf(label), 1);
          return route.fulfill({ json: { message: 'Label deleted' } });
        }
        if (rest === '/contacts' && method === 'GET') {
          const contacts = label.people
            .map((uuid) => ({ uuid, ...PEOPLE[uuid], avatar: null }))
            .sort((a, b) => (a.first_name ?? '').localeCompare(b.first_name ?? '', 'nb'));
          return route.fulfill({ json: { label: labelRow(label), contacts } });
        }
        if (rest === '/contacts' && method === 'POST' && body) {
          label.people.push(String(body.contact_uuid));
          return route.fulfill({ status: 201, json: { message: 'Label assigned' } });
        }
        const uuids = (body?.contact_uuids ?? []) as string[];
        if (rest === '/contacts/batch') {
          label.people = [...new Set([...label.people, ...uuids])];
          return route.fulfill({ json: { added: uuids.length } });
        }
        if (rest === '/contacts/batch-remove') {
          label.people = label.people.filter((p) => !uuids.includes(p));
          return route.fulfill({ json: { removed: uuids.length } });
        }
      }

      if (path === '/api/companies/import-from-label') {
        return route.fulfill({
          status: 201,
          json: { uuid: 'g-new', name: 'Naboer', member_count: 2 }
        });
      }
      return route.fallback();
    }
  );

  return { sent, circles, labels };
}
