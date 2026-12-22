// The app's three route lists, locked in (S-05). The test walks the Express app's router and
// checks every route against them, so a new route can't slip into one unnoticed:
//
// - PUBLIC: answers without a login. Each reason must match docs/security-model.md «Public
//   by design». Every other route must answer 401, 403 or 404 without a login.
// - LOGIN_ONLY: a limited member with every permission at «ingen» gets a 2xx answer, with an
//   empty body and made-up ids. These need only a login: no role or object check refuses
//   them. Every other route must refuse that member (a 400 for the empty body counts as
//   refused here; role and object checks with real bodies are in the area tests, and across
//   households in cross-household.test.ts).
// - TOKEN: what an AI token (`way_…`, scope write) may reach (utils/api-token-policy.js).
//
// A new route that lands in a list needs a line here with its reason (docs/testing.md).
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERMISSION_ACTIONS } from '../../src/contracts.ts';
import { EXTENSION_ZIP_NAME } from '../../src/platform/extension-package.ts';
import { checkApiTokenAccess } from '../../src/utils/api-token-policy.js';
import { app, as, createFamily, db, sessionToken, type Member } from './helpers.ts';
import { routes, split } from './routes.ts';

/** «METHOD /path» → why it needs no login (docs/security-model.md «Public by design»). */
const PUBLIC: Record<string, string> = {
  'GET /api/health': 'Uptime monitoring (Pulse): status, version and environment only',
  'GET /api/health/limits': "Pulse's rate-limit monitor: whether a limit refused anyone, no addresses",
  'GET /api': 'Uptime monitoring: name and version only',
  'GET /api/extension': 'The browser extension for download; its code is public on GitHub (owner, 2026-12-22)',
  [`GET /api/extension/${EXTENSION_ZIP_NAME}`]: 'The browser extension for download; its code is public on GitHub (owner, 2026-12-22)',
  'POST /api/auth/register': 'First user of a fresh install; off unless a system admin turns it on',
  'GET /api/system/registration-status': 'Whether registration is open, for the sign-in screen',
  'POST /api/auth/login': 'Signing in',
  'POST /api/auth/2fa/verify': 'Signing in: the TOTP step',
  'POST /api/auth/2fa/email/verify': 'Signing in: the e-mail code step',
  'POST /api/auth/2fa/email/resend': 'Signing in: a new e-mail code',
  'POST /api/auth/passkey/login-options': 'Signing in with a passkey: the challenge',
  'POST /api/auth/passkey/login': 'Signing in with a passkey',
  'POST /api/auth/forgot-password': 'Password reset by e-mail',
  'POST /api/auth/reset-password': 'Password reset with the e-mailed token',
  'POST /api/auth/invitation': 'Opening an invitation link',
  'POST /api/auth/invitation/accept': 'Accepting an invitation (sets the password)',
  'POST /api/auth/refresh': 'A new access token from the refresh cookie',
  'POST /api/auth/logout': 'Ending the session in the refresh cookie',
  'GET /api/public/wishlists/:token': 'Wishlist share link for family without an account',
  'GET /api/public/wishlists/:token/image': "Wishlist share link: the product's own picture",
  'GET /api/signage/feed/:token': 'Info screen on a TV: the feed',
  'GET /api/signage/media/:token': 'Info screen on a TV: pictures from its own feed',
  'POST /api/portal/auth/login': 'Family portal login (the portal is switched off in code)',
  'POST /api/portal/auth/link': 'Family portal share link (the portal is switched off in code)',
  'POST /api/portal/auth/refresh': 'Family portal token refresh (the portal is switched off in code)',
  'POST /api/portal/auth/logout': 'Family portal logout (the portal is switched off in code)'
};

/** «METHOD /path» → why any signed-in member reaches it (see the top of the file). */
const LOGIN_ONLY: Record<string, string> = {
  // The user's own account
  'GET /api/auth/me': 'Own user, household and permissions',
  'GET /api/auth/my-tenants': 'Own households',
  'GET /api/auth/household': 'Own household: name and members, as the app shows them to all',
  'GET /api/auth/2fa/status': 'Own two-factor status',
  'POST /api/auth/2fa/setup': 'Own two-factor: a new secret, not active until confirmed',
  'GET /api/auth/passkeys': 'Own passkeys',
  'POST /api/auth/passkey/register-options': 'Own new passkey: the challenge',
  'GET /api/auth/sessions': 'Own sessions',
  'DELETE /api/auth/sessions': 'Ends own other sessions',
  'GET /api/auth/login-history': 'Own sign-ins and failed attempts',
  'PUT /api/auth/profile': 'Own profile',
  'GET /api/events': 'Change stream for open screens: says what changed, never data (not called: stays open)',
  'GET /api/notifications/feed': 'Own notifications',
  'POST /api/notifications/mark-read': 'Own notifications',
  'GET /api/notifications/overrides': 'Own notification choices per person',
  'GET /api/notifications/prefs': 'Own notification settings',
  'GET /api/notifications/push/vapid-key': 'The public push key',
  'POST /api/notifications/push/test': 'A test push to own devices',
  // Lists and searches, filtered by household, visibility and sensitive mode
  'GET /api/contacts': 'People list (visibleContacts)',
  'GET /api/contacts/directory': 'People list (visibleContacts)',
  'GET /api/contacts/search/global': 'Search (visibleContacts, visiblePosts)',
  'GET /api/contacts/mention-suggestions': '@-picker (visibleContacts)',
  'GET /api/contacts/birth-years/list': 'Birth years of visible people',
  'GET /api/contacts/upcoming-birthdays/list': 'Birthdays of visible people',
  'GET /api/contacts/field-types/list': 'The fixed contact field types',
  'POST /api/reports/contacts': 'Report over visible people',
  'GET /api/posts/timeline': 'Timeline (visiblePosts)',
  'GET /api/posts/memories/day': 'Memories (visiblePosts)',
  'GET /api/posts/map': 'Photo map (visiblePosts)',
  'POST /api/posts': 'Writing a post; audience checked (resolvePostVisibility)',
  'GET /api/calendar/upcoming': 'Dates of visible people and groups',
  'GET /api/companies': 'Groups list (the household)',
  'GET /api/companies/directory': 'Groups list (the household)',
  'GET /api/companies/brreg/search': 'Public company register lookup (not called: goes out to Brønnøysund)',
  'GET /api/companies/brreg/:orgNumber': 'Public company register lookup (not called: goes out to Brønnøysund)',
  'GET /api/companies/brreg/units/:orgNumber': 'Public company register lookup (not called: goes out to Brønnøysund)',
  'GET /api/addresses/map': 'Addresses of visible people',
  'GET /api/relationships/graph': 'Family graph of visible people',
  'GET /api/relationships/types': 'The fixed relationship types',
  'GET /api/relationships/consistency': 'Relationship checks over visible people',
  'GET /api/relationships/suggestions': 'Suggestions over visible people',
  'GET /api/relationships/suggestions/dismissed': 'Suggestions over visible people',
  'GET /api/labels': 'Labels of the household',
  'GET /api/life-events': 'Life events of visible people',
  'GET /api/life-events/types': 'The life event types',
  'GET /api/reminders': 'Own reminders',
  'GET /api/circles/mine': 'Circles the user is in',
  'GET /api/books': 'Photo books of the household',
  'POST /api/books/preview': 'Photo book preview (visiblePosts, shared/family only)',
  'GET /api/gifts/events': 'Occasions (gift secrecy in domain/gifts/access.ts)',
  'GET /api/gifts/orders': 'Gifts (visibleOrders, hideOwnSurprises)',
  'GET /api/gifts/planning': 'Gift planning (gift secrecy)',
  'GET /api/gifts/shopping': 'Shopping list (gift secrecy)',
  'GET /api/gifts/products': 'Products of the household',
  'GET /api/gifts/wishlists': 'Wishlists (gift secrecy)',
  'GET /api/gifts/wishlist-shares': 'Share links: any member may see and revoke them',
  'DELETE /api/gifts/products/links/:id': 'Answers 200 for a link that is not there; gifts.delete is checked on a real one'
};

/** Not called by the sweeps: they never answer, or call out of the house. In LOGIN_ONLY too. */
const NOT_CALLED = new Set<string>([
  'GET /api/events',
  'GET /api/companies/brreg/search',
  'GET /api/companies/brreg/:orgNumber',
  'GET /api/companies/brreg/units/:orgNumber'
]);

const READ = 'Reading, as the token’s user sees it';
const WRITE = 'Adding or changing, with the token’s user’s rights (scope write)';

/** «METHOD /path» → why an AI token may reach it (docs/security-auth.md «API tokens»). */
const TOKEN: Record<string, string> = {
  'GET /api/contacts': READ,
  'GET /api/contacts/:uuid': READ,
  'GET /api/contacts/:uuid/profile': READ,
  'GET /api/contacts/:uuid/tagged-photos': READ,
  'GET /api/contacts/birth-years/list': READ,
  'GET /api/contacts/directory': READ,
  'GET /api/contacts/field-types/list': READ,
  'GET /api/contacts/mention-suggestions': READ,
  'GET /api/contacts/search/global': READ,
  'GET /api/contacts/upcoming-birthdays/list': READ,
  'POST /api/contacts': WRITE,
  'POST /api/contacts/by-links': 'Looks people up by profile links (a read sent as POST)',
  'PUT /api/contacts/:uuid': WRITE,
  'POST /api/contacts/:uuid/fields': WRITE,
  'PUT /api/contacts/:uuid/fields/:fieldId': WRITE,
  'GET /api/companies': READ,
  'GET /api/companies/:uuid': READ,
  'GET /api/companies/:uuid/member-history': READ,
  'GET /api/companies/:uuid/page': READ,
  'GET /api/companies/directory': READ,
  'GET /api/companies/brreg/:orgNumber': 'Public company register lookup',
  'GET /api/companies/brreg/search': 'Public company register lookup',
  'GET /api/companies/brreg/units/:orgNumber': 'Public company register lookup',
  'POST /api/companies': WRITE,
  'PUT /api/companies/:uuid': WRITE,
  'POST /api/companies/:uuid/dates': WRITE,
  'PUT /api/companies/dates/:dateId': WRITE,
  'POST /api/companies/:uuid/employees': WRITE,
  'PUT /api/companies/employees/:linkId': WRITE,
  'GET /api/addresses/:id': READ,
  'GET /api/addresses/duplicates': READ,
  'GET /api/addresses/map': READ,
  'GET /api/addresses/search': READ,
  'POST /api/addresses': WRITE,
  'POST /api/addresses/link': WRITE,
  'PUT /api/addresses/:addressId': WRITE,
  'PATCH /api/addresses/residents/:linkId': WRITE,
  'PATCH /api/addresses/contact/:contactUuid/:addressId/move-in': WRITE,
  'PATCH /api/addresses/contact/:contactUuid/:addressId/move-out': WRITE,
  'GET /api/relationships/consistency': READ,
  'GET /api/relationships/graph': READ,
  'GET /api/relationships/suggestions': READ,
  'GET /api/relationships/suggestions/dismissed': READ,
  'GET /api/relationships/types': READ,
  'POST /api/relationships': WRITE,
  'PUT /api/relationships/:id': WRITE,
  'POST /api/relationships/suggestions/restore': 'Brings a set-aside suggestion back (setting aside is blocked)',
  'GET /api/life-events': READ,
  'GET /api/life-events/types': READ,
  'POST /api/life-events': WRITE,
  'PUT /api/life-events/:uuid': WRITE,
  'GET /api/labels': READ,
  'GET /api/labels/:id/contacts': READ,
  'POST /api/labels': WRITE,
  'PUT /api/labels/:id': WRITE,
  'POST /api/labels/:id/contacts': WRITE,
  'POST /api/labels/:id/contacts/batch': WRITE,
  'GET /api/gifts/events': READ,
  'GET /api/gifts/events/:uuid': READ,
  'GET /api/gifts/history/:contactUuid': READ,
  'GET /api/gifts/orders': READ,
  'GET /api/gifts/planning': READ,
  'GET /api/gifts/planning/earlier': READ,
  'GET /api/gifts/products': READ,
  'GET /api/gifts/products/:uuid': READ,
  'GET /api/gifts/products/:uuid/links': READ,
  'GET /api/gifts/products/scrape': 'Reads a shop page for a product (SSRF-safe fetch)',
  'GET /api/gifts/shopping': READ,
  'GET /api/gifts/wishlists': READ,
  'GET /api/gifts/wishlists/:uuid': READ,
  'POST /api/gifts/events': WRITE,
  'PUT /api/gifts/events/:uuid': WRITE,
  'PUT /api/gifts/events/:uuid/givers': WRITE,
  'POST /api/gifts/events/:uuid/received': WRITE,
  'POST /api/gifts/events/:uuid/recipients': WRITE,
  'PUT /api/gifts/recipients/:uuid': WRITE,
  'POST /api/gifts/orders': WRITE,
  'PUT /api/gifts/orders/:uuid': WRITE,
  'PATCH /api/gifts/orders/:uuid/status': WRITE,
  'POST /api/gifts/products': WRITE,
  'PUT /api/gifts/products/:uuid': WRITE,
  'PUT /api/gifts/products/:uuid/shops': WRITE,
  'POST /api/gifts/products/:uuid/links': WRITE,
  'PUT /api/gifts/products/links/:id': WRITE,
  'PUT /api/gifts/notes': WRITE,
  'POST /api/gifts/wishlists': WRITE,
  'POST /api/gifts/wishlists/:uuid/items': WRITE,
  'PUT /api/gifts/wishlists/:uuid/items/:id': WRITE
};

/** A path with made-up values for its parameters. */
function concrete(path: string): string {
  return path.replace(/:(\w+)/g, (_, name: string) =>
    name === 'uuid' || name.endsWith('Uuid')
      ? '00000000-0000-4000-8000-000000000000'
      : name === 'token'
        ? 'x'.repeat(48)
        : '999999'
  );
}

// Login and invitation routes share a limit of 20 per address: each call comes from its own.
let seq = 0;
const freshAddress = () => `10.77.${Math.floor(++seq / 200)}.${(seq % 200) + 1}`;

/** A body for the LOGIN_ONLY routes that refuse an empty one; the rest get {}. */
const BODIES: Record<string, object> = {
  'POST /api/posts': { body: 'Sveip' }
};

/** Admin-only routes that read a body or a query: anyone else gets 403 before it is read. */
const ADMIN_INPUT = [
  'PUT /api/auth/tenant',
  'PUT /api/auth/tenant/security',
  'POST /api/auth/invite',
  'PUT /api/auth/members/:uuid',
  'PUT /api/auth/permissions',
  'POST /api/auth/members/:uuid/invitation',
  'GET /api/auth/tenant/access-log',
  'GET /api/system/access-log'
];

function call(key: string, token?: string) {
  const { verb, path } = split(key);
  let req = request(app)[verb](concrete(path)).set('X-Forwarded-For', freshAddress());
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  if (verb !== 'get' && verb !== 'delete') req = req.send(BODIES[key] ?? {});
  return req;
}

const all = routes();
let limitedUser: { id: number; tenant_id: number };

beforeAll(async () => {
  const family = await createFamily(['Mor', 'Ella']);
  const [admin, ella] = family.members as [Member, Member];
  await as(admin)
    .put(`/api/auth/members/${ella.uuid}`)
    .set('X-Forwarded-For', freshAddress())
    .send({ role: 'limited' })
    .expect(200);
  for (const action of PERMISSION_ACTIONS) {
    await as(admin).put('/api/auth/permissions').send({ role: 'limited', action, scope: 'none' }).expect(200);
  }
  limitedUser = await db('users').where({ id: ella.id }).first();
});

afterAll(async () => {
  await db.destroy();
});

describe('route lists', () => {
  it('finds the routes', () => {
    expect(all.length).toBeGreaterThan(200);
  });

  it('lists only routes that exist', () => {
    const stale = [...Object.keys(PUBLIC), ...Object.keys(LOGIN_ONLY), ...Object.keys(TOKEN), ...NOT_CALLED];
    expect(stale.filter((key) => !all.includes(key))).toEqual([]);
  });

  it('refuses every route but PUBLIC without a login', async () => {
    const open: string[] = [];
    for (const key of all) {
      if (key in PUBLIC) continue;
      const res = await call(key);
      if (![401, 403, 404].includes(res.status)) open.push(`${key} → ${res.status}`);
    }
    expect(open).toEqual([]);
  });

  it('refuses files under /uploads without a login', async () => {
    const res = await request(app).get('/uploads/posts/1/x.webp').set('X-Forwarded-For', freshAddress());
    expect(res.status).toBe(401);
  });

  it('lets a limited member with no permissions reach only LOGIN_ONLY', async () => {
    const open: string[] = [];
    for (const key of all) {
      if (key in PUBLIC || NOT_CALLED.has(key)) continue;
      // A fresh session for each call: a route that ends sessions must not hide the rest.
      const res = await call(key, await sessionToken(limitedUser));
      const reached = res.status < 300;
      if (reached !== (key in LOGIN_ONLY)) open.push(`${key} → ${res.status}`);
    }
    expect(open).toEqual([]);
  }, 120_000);

  it('refuses a member on admin-only routes with 403, before a 400 about the body', async () => {
    expect(ADMIN_INPUT.filter((key) => !all.includes(key))).toEqual([]);
    const answers: string[] = [];
    for (const key of ADMIN_INPUT) {
      // An empty body or query: most of these routes would answer 400 to an admin
      const res = await call(key, await sessionToken(limitedUser));
      answers.push(`${key} → ${res.status}`);
    }
    expect(answers).toEqual(ADMIN_INPUT.map((key) => `${key} → 403`));
  });

  it('lets an AI token reach only TOKEN', () => {
    const reachable = all.filter((key) => {
      const [method = '', path = ''] = key.split(' ');
      return checkApiTokenAccess(method, concrete(path), 'write') === null;
    });
    expect(reachable).toEqual(Object.keys(TOKEN).sort());
  });
});
