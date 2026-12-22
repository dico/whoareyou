// Households are watertight (S-06, docs/security-access.md «Tenant isolation»). Household B
// has a row in every main area; the admin of household A (the strongest role there) then
// - calls every GET and DELETE route that takes an id with B's ids,
// - changes B's rows through the write routes, with valid bodies,
// - names B's rows in A's own writes and in the pickers' query parameters,
// - reads every list and search without an id, with B's ids and B's text in the query.
// Every answer must be 403 or 404, or leave B out; afterwards none of B's rows has changed
// and nothing of A's points at B's person.
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTACT_REFERENCES } from '../../src/domain/contacts/merge.ts';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';
import { routes, split } from './routes.ts';

const MARK = `Zqxb${Date.now().toString(36)}`;
const BOX = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };

let a: Member, b: Member;
/** B's rows, by kind. */
const B: Record<string, string | number> = {};
/** A's own rows, to name B's in. */
const A: Record<string, string | number> = {};

/** A small picture, so the photo routes (tags) take it. */
const picture = () => sharp({ create: { width: 16, height: 16, channels: 3, background: '#808080' } }).png().toBuffer();

async function created(res: request.Response, pick: (body: never) => string | number) {
  if (res.status !== 201 && res.status !== 200) throw new Error(`setup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return pick(res.body as never);
}

beforeAll(async () => {
  [a] = (await createFamily(['Anne'])).members as [Member];
  [b] = (await createFamily(['Bjorn'])).members as [Member];
  // The first user of a fresh database is a system admin, who reads the installation's audit
  // log on purpose (docs/security-model.md). Here A is only a household admin.
  await db('users').where({ id: a.id }).update({ is_system_admin: false });
  const by = as(b);
  const fieldType = (await db('contact_field_types').first('id')) as { id: number };
  const lifeType = (await db('life_event_types').whereNull('tenant_id').first('id')) as { id: number };

  B.contact = await created(await by.post('/api/contacts').send({ first_name: MARK }), (r: { contact: { uuid: string } }) => r.contact.uuid);
  B.contact2 = await created(await by.post('/api/contacts').send({ first_name: `${MARK}to` }), (r: { contact: { uuid: string } }) => r.contact.uuid);
  B.field = await created(
    await by.post(`/api/contacts/${B.contact}/fields`).send({ field_type_id: fieldType.id, value: `${MARK}@b.example` }),
    (r: { field: { id: number } }) => r.field.id
  );
  B.post = await created(
    await by.post('/api/posts').send({ body: MARK, visibility: 'shared', about_contact_uuid: B.contact, contact_uuids: [B.contact2] }),
    (r: { post: { uuid: string } }) => r.post.uuid
  );
  const media = await by.post(`/api/posts/${B.post}/media`).attach('media', await picture(), { filename: 'b.png', contentType: 'image/png' });
  B.media = await created(media, (r: { media: { id: number }[] }) => r.media[0]!.id);
  B.mediaFile = (media.body as { media: { file_path: string }[] }).media[0]!.file_path;
  B.comment = await created(await by.post(`/api/posts/${B.post}/comments`).send({ body: MARK }), (r: { comment: { id: number } }) => r.comment.id);
  B.group = await created(await by.post('/api/companies').send({ name: MARK }), (r: { company: { uuid: string } }) => r.company.uuid);
  B.employee = await created(
    await by.post(`/api/companies/${B.group}/employees`).send({ contact_uuid: B.contact }),
    (r: { link_id: number }) => r.link_id
  );
  B.groupDate = await created(
    await by.post(`/api/companies/${B.group}/dates`).send({ title: MARK, date: '2027-05-17' }),
    (r: { id: number }) => r.id
  );
  B.address = await created(
    await by.post('/api/addresses').send({ contact_uuid: B.contact, street: `${MARK}veien 1`, city: 'Bergen' }),
    (r: { address: { id: number } }) => r.address.id
  );
  B.resident = ((await db('contact_addresses').where({ address_id: B.address }).first('id')) as { id: number }).id;
  B.relationship = await created(
    await by.post('/api/relationships').send({ contact_uuid: B.contact, related_contact_uuid: B.contact2, type: 'parent' }),
    (r: { id: number }) => r.id
  );
  B.label = await created(await by.post('/api/labels').send({ name: MARK }), (r: { label: { id: number } }) => r.label.id);
  await by.post(`/api/labels/${B.label}/contacts`).send({ contact_uuid: B.contact }).expect(201);
  B.lifeEvent = await created(
    await by.post('/api/life-events').send({ contact_uuid: B.contact, event_type_id: lifeType.id, event_date: '2020-01-01', description: MARK }),
    (r: { uuid: string }) => r.uuid
  );
  // A type of B's own (made by import; no route makes one)
  [B.lifeType] = await db('life_event_types').insert({ tenant_id: (await db('users').where({ id: b.id }).first()).tenant_id, name: MARK, icon: 'x', color: '#000000', sort_order: 99 });
  B.product = await created(await by.post('/api/gifts/products').send({ name: MARK }), (r: { product: { uuid: string } }) => r.product.uuid);
  B.productLink = await created(
    await by.post(`/api/gifts/products/${B.product}/links`).send({ url: 'https://b.example/vare' }),
    (r: { id: number }) => r.id
  );
  B.event = await created(
    await by.post('/api/gifts/events').send({ name: MARK, event_type: 'christmas', event_date: '2027-12-24', honoree_contact_uuids: [B.contact] }),
    (r: { uuid: string }) => r.uuid
  );
  B.order = await created(
    await by.post('/api/gifts/orders').send({ title: MARK, recipient_uuids: [B.contact], event_uuid: B.event, product_uuid: B.product }),
    (r: { uuid: string }) => r.uuid
  );
  B.wishlist = await created(
    await by.post('/api/gifts/wishlists').send({ contact_uuid: B.contact, name: MARK }),
    (r: { uuid: string }) => r.uuid
  );
  B.wish = await created(await by.post(`/api/gifts/wishlists/${B.wishlist}/items`).send({ title: MARK }), (r: { id: number }) => r.id);
  await by.post('/api/gifts/wishlist-shares').send({ contact_uuids: [B.contact], note: MARK }).expect(201);
  B.share = ((await db('wishlist_shares').orderBy('id', 'desc').first('uuid')) as { uuid: string }).uuid;
  B.tag = await created(
    await by.post('/api/photo-tags').send({ media: B.media, contact_uuid: B.contact, box: BOX }),
    (r: { tag: { uuid: string } }) => r.tag.uuid
  );
  B.screen = await created(
    await by.post('/api/signage').send({ name: MARK, contact_uuids: [B.contact] }),
    (r: { screen: { uuid: string } }) => r.screen.uuid
  );
  B.guest = await created(
    await by.post('/api/portal-admin/guests').send({ display_name: MARK, contact_uuids: [B.contact] }),
    (r: { uuid: string }) => r.uuid
  );
  B.portalLink = await created(
    await by.post('/api/portal-admin/links').send({ contact_uuids: [B.contact] }),
    (r: { uuid: string }) => r.uuid
  );
  B.circle = await created(
    await by.post('/api/circles').send({ name: MARK, user_uuids: [b.uuid] }),
    (r: { circle: { uuid: string } }) => r.circle.uuid
  );

  // A's own rows, to point at B's from
  A.contact = a.contactUuid;
  A.group = await created(await as(a).post('/api/companies').send({ name: 'Anne sin gruppe' }), (r: { company: { uuid: string } }) => r.company.uuid);
  A.label = await created(await as(a).post('/api/labels').send({ name: 'Anne sin etikett' }), (r: { label: { id: number } }) => r.label.id);
  A.post = await created(await as(a).post('/api/posts').send({ body: 'Annes innlegg', visibility: 'shared' }), (r: { post: { uuid: string } }) => r.post.uuid);
  const aMedia = await as(a).post(`/api/posts/${A.post}/media`).attach('media', await picture(), { filename: 'a.png', contentType: 'image/png' });
  A.media = await created(aMedia, (r: { media: { id: number }[] }) => r.media[0]!.id);
  A.product = await created(await as(a).post('/api/gifts/products').send({ name: 'Annes vare' }), (r: { product: { uuid: string } }) => r.product.uuid);
  A.wishlist = await created(await as(a).post('/api/gifts/wishlists').send({ contact_uuid: A.contact, name: 'Annes' }), (r: { uuid: string }) => r.uuid);
  await settle();
});

afterAll(async () => {
  await db.destroy();
});

/** B's id for a route parameter, from the segment before it; undefined when B has none. */
function idFor(path: string, segments: string[], i: number): string | number | undefined {
  const name = segments[i]!.slice(1);
  const before = segments[i - 1] ?? '';
  const area = segments[2] ?? '';
  if (name === 'contactUuid') return B.contact;
  if (name === 'groupUuid') return B.group;
  if (name === 'addressId') return B.address;
  const byBefore: Record<string, string | number | undefined> = {
    contacts: B.contact,
    fields: B.field,
    posts: B.post,
    media: B.media,
    comments: B.comment,
    companies: B.group,
    dates: B.groupDate,
    employees: B.employee,
    addresses: B.address,
    residents: B.resident,
    relationships: B.relationship,
    labels: B.label,
    'life-events': B.lifeEvent,
    events: B.event,
    orders: B.order,
    products: B.product,
    wishlists: B.wishlist,
    items: B.wish,
    'wishlist-shares': B.share,
    history: B.contact,
    signage: B.screen,
    guests: B.guest,
    'photo-tags': B.tag,
    circles: B.circle,
    permanent: area === 'contacts' ? B.contact : area === 'posts' ? B.post : undefined,
    links: area === 'gifts' ? B.productLink : area === 'portal-admin' ? B.portalLink : undefined
  };
  return Object.hasOwn(byBefore, before) && path.startsWith('/api/') ? byBefore[before] : undefined;
}

/** The path with B's ids, or null when a parameter has no B row to point at. */
function withB(path: string): string | null {
  const segments = path.split('/');
  for (let i = 0; i < segments.length; i++) {
    if (!segments[i]!.startsWith(':')) continue;
    const id = idFor(path, segments, i);
    if (id === undefined) return null;
    segments[i] = String(id);
  }
  return segments.join('/');
}

/** Everything of B's that could change, to compare before and after. */
async function snapshot() {
  const tenantB = ((await db('users').where({ id: b.id }).first('tenant_id')) as { tenant_id: number }).tenant_id;
  const tables = (
    (await db('information_schema.columns')
      .where({ table_schema: db.raw('DATABASE()'), column_name: 'tenant_id' })
      .select(db.raw('TABLE_NAME as t'))) as { t: string }[]
  ).map((r) => r.t);
  const rows: Record<string, unknown[]> = {};
  const skip = new Set(['audit_log', 'access_log', 'notifications', 'contact_views', 'sessions', 'api_tokens']);
  for (const table of tables.sort()) {
    if (skip.has(table)) continue;
    const list = (await db(table).where({ tenant_id: tenantB }).orderBy(db.raw('1'))) as Record<string, unknown>[];
    rows[table] = list.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([column]) => column !== 'updated_at' && column !== 'last_accessed_at'))
    );
  }
  const contactId = ((await db('contacts').where({ uuid: B.contact }).first('id')) as { id: number }).id;
  const refs: Record<string, number> = {};
  for (const ref of CONTACT_REFERENCES) {
    const [{ n }] = (await db(ref.table).where(ref.column, contactId).count('* as n')) as [{ n: number }];
    refs[`${ref.table}.${ref.column}`] = Number(n);
  }
  return { rows, refs };
}

const all = routes();
const leaks: string[] = [];
/** Deletes that answer 200 for a row that isn't there (in the household); the last test checks B's row is. */
const NOT_THERE_OK = new Set(['DELETE /api/gifts/products/links/:id']);
let before: Awaited<ReturnType<typeof snapshot>>;

/** The answer leaks if it is a success that carries B's text or any of B's ids. */
function leaked(key: string, res: request.Response) {
  if (res.status >= 300) return;
  const text = res.text ?? '';
  const ids = Object.values(B).filter((v) => typeof v === 'string' && v.length > 8) as string[];
  if (text.includes(MARK) || ids.some((id) => text.includes(id))) leaks.push(`${key} → ${res.status}`);
}

describe('household A asks for household B', () => {
  it('starts from a full household B', async () => {
    expect(Object.values(B).every((v) => v !== undefined && v !== '')).toBe(true);
    // The leak check sees B's rows where they belong
    leaked('B reads its own people', await as(b).get('/api/contacts'));
    expect(leaks).toEqual(['B reads its own people → 200']);
    leaks.length = 0;
    before = await snapshot();
    expect(Object.keys(before.rows).length).toBeGreaterThan(20);
  });

  it('refuses every GET and DELETE with B’s ids', async () => {
    const open: string[] = [];
    let called = 0;
    const keys = all.filter((k) => k.includes(':') && /^(GET|DELETE) /.test(k));
    // Reads first, so a delete that got through can't hide a read
    for (const key of [...keys.filter((k) => k.startsWith('GET')), ...keys.filter((k) => k.startsWith('DELETE'))]) {
      const { verb, path } = split(key);
      if (path.startsWith('/api/public/') || path.startsWith('/api/signage/feed') || path.startsWith('/api/signage/media')) continue;
      const url = withB(path);
      if (!url) continue;
      called++;
      const res = await as(a)[verb](url);
      const ok = [403, 404].includes(res.status) || (NOT_THERE_OK.has(key) && res.status < 300);
      if (!ok) open.push(`${key} → ${res.status}`);
    }
    expect(open).toEqual([]);
    expect(called).toBeGreaterThan(40);
  });

  it('refuses changes to B’s rows', async () => {
    const writes: [string, string, object][] = [
      ['put', `/api/contacts/${B.contact}`, { first_name: 'Endret' }],
      ['post', `/api/contacts/${B.contact}/fields`, { field_type_id: 1, value: 'x' }],
      ['put', `/api/contacts/${B.contact}/fields/${B.field}`, { value: 'x' }],
      ['put', `/api/posts/${B.post}`, { body: 'Endret' }],
      ['post', `/api/posts/${B.post}/comments`, { body: 'Hei' }],
      ['post', `/api/posts/${B.post}/hide-memory`, {}],
      ['post', `/api/posts/${B.post}/media/${B.media}/rotate`, { degrees: 90 }],
      ['put', `/api/companies/${B.group}`, { name: 'Endret' }],
      ['post', `/api/companies/${B.group}/employees`, { contact_uuid: A.contact }],
      ['post', `/api/companies/${B.group}/dates`, { title: 'x', date: '2027-01-01' }],
      ['put', `/api/companies/dates/${B.groupDate}`, { title: 'Endret' }],
      ['put', `/api/companies/employees/${B.employee}`, { title: 'Endret' }],
      ['put', `/api/addresses/${B.address}`, { street: 'Endret' }],
      ['patch', `/api/addresses/residents/${B.resident}`, { moved_in_date: '2020-01-01' }],
      ['patch', `/api/addresses/contact/${B.contact}/${B.address}/move-out`, { moved_out_date: '2026-01-01' }],
      ['put', `/api/relationships/${B.relationship}`, { notes: 'Endret' }],
      ['put', `/api/labels/${B.label}`, { name: 'Endret' }],
      ['post', `/api/labels/${B.label}/contacts`, { contact_uuid: A.contact }],
      ['post', `/api/labels/${B.label}/contacts/batch`, { contact_uuids: [A.contact] }],
      ['put', `/api/life-events/${B.lifeEvent}`, { description: 'Endret' }],
      ['put', `/api/gifts/events/${B.event}`, { name: 'Endret' }],
      ['post', `/api/gifts/events/${B.event}/recipients`, { recipients: [{ contact_uuids: [A.contact] }] }],
      ['put', `/api/gifts/orders/${B.order}`, { title: 'Endret' }],
      ['patch', `/api/gifts/orders/${B.order}/status`, { status: 'purchased' }],
      ['put', `/api/gifts/products/${B.product}`, { name: 'Endret' }],
      ['post', `/api/gifts/products/${B.product}/links`, { url: 'https://a.example/' }],
      ['put', `/api/gifts/products/links/${B.productLink}`, { url: 'https://a.example/' }],
      ['post', `/api/gifts/products/${B.product}/merge`, { into_uuid: A.product }],
      ['post', `/api/gifts/wishlists/${B.wishlist}/items`, { title: 'x' }],
      ['put', `/api/gifts/wishlists/${B.wishlist}/items/${B.wish}`, { title: 'Endret' }],
      ['put', `/api/gifts/wishlist-shares/${B.share}`, { contact_uuids: [A.contact], note: 'Endret' }],
      ['post', `/api/photo-tags/${B.tag}/profile-photo`, {}],
      ['patch', `/api/signage/${B.screen}`, { name: 'Endret' }],
      ['post', `/api/signage/${B.screen}/regenerate-token`, {}],
      ['put', `/api/portal-admin/guests/${B.guest}`, { display_name: 'Endret' }],
      ['put', `/api/portal-admin/guests/${B.guest}/contacts`, { contact_uuids: [A.contact] }],
      ['put', `/api/circles/${B.circle}`, { name: 'Endret', user_uuids: [a.uuid] }]
    ];
    const open: string[] = [];
    for (const [verb, url, body] of writes) {
      const res = await as(a)[verb as 'post'](url).send(body);
      if (![403, 404].includes(res.status)) open.push(`${verb.toUpperCase()} ${url} → ${res.status}`);
    }
    expect(open).toEqual([]);
  });

  it('does not let A point at B’s rows from its own', async () => {
    const writes: [string, string, object][] = [
      ['post', '/api/relationships', { contact_uuid: A.contact, related_contact_uuid: B.contact, type: 'parent' }],
      ['post', '/api/posts', { body: 'x', contact_uuids: [B.contact] }],
      ['post', '/api/posts', { body: 'x', about_contact_uuid: B.contact }],
      ['post', '/api/posts', { body: 'x', company_uuid: B.group }],
      ['post', '/api/posts', { body: 'x', group_uuids: [B.group] }],
      ['post', '/api/posts', { body: 'x', visibility: 'circle', circle_uuid: B.circle }],
      ['put', `/api/posts/${A.post}`, { contact_uuids: [B.contact] }],
      ['post', '/api/addresses', { contact_uuid: B.contact, street: 'x' }],
      ['post', '/api/addresses/link', { contact_uuid: A.contact, address_id: B.address }],
      ['post', `/api/companies/${A.group}/employees`, { contact_uuid: B.contact }],
      ['post', `/api/labels/${A.label}/contacts`, { contact_uuid: B.contact }],
      ['post', `/api/labels/${A.label}/contacts/batch`, { contact_uuids: [B.contact] }],
      ['post', '/api/life-events', { contact_uuid: B.contact, event_type_id: 1, event_date: '2020-01-01' }],
      ['post', '/api/life-events', { contact_uuid: A.contact, event_type_id: B.lifeType, event_date: '2020-01-01' }],
      ['post', '/api/gifts/orders', { title: 'x', recipient_uuids: [B.contact] }],
      ['post', '/api/gifts/orders', { title: 'x', product_uuid: B.product }],
      ['post', `/api/gifts/products/${A.product}/merge`, { into_uuid: B.product }],
      ['post', '/api/gifts/orders', { title: 'x', event_uuid: B.event }],
      ['post', '/api/gifts/events', { name: 'x', event_type: 'birthday', event_date: '2027-01-01', honoree_contact_uuids: [B.contact] }],
      ['post', '/api/gifts/wishlists', { contact_uuid: B.contact, name: 'x' }],
      ['post', '/api/gifts/wishlist-shares', { contact_uuids: [B.contact] }],
      ['post', '/api/photo-tags', { media: B.media, contact_uuid: A.contact, box: BOX }],
      ['post', '/api/photo-tags', { media: A.media, contact_uuid: B.contact, box: BOX }],
      ['post', '/api/signage', { name: 'x', contact_uuids: [B.contact] }],
      ['post', '/api/portal-admin/guests', { display_name: 'x', contact_uuids: [B.contact] }],
      ['post', '/api/portal-admin/links', { contact_uuids: [B.contact] }],
      ['post', '/api/circles', { name: 'Annes krets', user_uuids: [b.uuid] }],
      ['post', '/api/books/preview', { contact_uuids: [B.contact] }],
      ['post', '/api/reports/contacts', { contact_uuids: [B.contact] }],
      ['post', '/api/contacts/by-links', { urls: ['https://b.example/'] }]
    ];
    for (const [verb, url, body] of writes) leaked(`${verb.toUpperCase()} ${url} ${JSON.stringify(body)}`, await as(a)[verb as 'post'](url).send(body));
    expect(leaks).toEqual([]);
    await settle();
    // Nothing of A's points at B's person (the counts are compared at the end)
    const life = await db('life_events').where({ event_type_id: B.lifeType }).count('* as n');
    expect(Number((life[0] as { n: number }).n)).toBe(0);
    expect(await db('visibility_circle_members').where({ user_id: b.id })).toHaveLength(1);
  });

  it('leaves B out of every list, search and picker, also with B’s ids in the query', async () => {
    const skip = new Set(['GET /api/events', 'GET /api/companies/brreg/search', 'GET /api/extension/whoareyou-utvidelse.zip']);
    const lists = all.filter((k) => k.startsWith('GET ') && !k.includes(':') && !skip.has(k));
    const queries = [
      `q=${MARK}&search=${MARK}&label=${MARK}`,
      new URLSearchParams({
        contact: String(B.contact),
        contact_uuid: String(B.contact),
        group: String(B.group),
        company: String(B.group),
        event: String(B.event),
        media: String(B.media),
        keep: String(B.group),
        merge: String(B.group),
        scope: 'all'
      }).toString()
    ];
    for (const key of lists) {
      for (const query of ['', ...queries]) {
        leaked(`${key}?${query}`, await as(a).get(`${split(key).path}?${query}`));
      }
    }
    for (const url of [
      `/api/photo-tags?media=${B.media}`,
      `/api/posts/timeline?scope=all&contact=${B.contact}`,
      `/api/posts/timeline?scope=all&group=${B.group}`,
      `/api/gifts/planning?event=${B.event}`,
      `/api/gifts/planning/earlier?event=${B.event}`,
      `/api/gifts/wishlists?contact_uuid=${B.contact}`,
      `/api/contacts?company=${B.group}`,
      `/api/posts/gallery?contact_uuid=${B.contact}`,
      `/api/contacts/tools/merge-preview?keep=${B.contact}&merge=${B.contact2}`,
      `/api/companies/tools/merge-preview?keep=${B.group}&merge=${A.group}`
    ]) {
      leaked(`GET ${url}`, await as(a).get(url));
    }
    expect(leaks).toEqual([]);
  }, 120_000);

  it('refuses B’s files', async () => {
    const res = await request(app).get(String(B.mediaFile)).set('Authorization', `Bearer ${a.token}`);
    expect([403, 404]).toContain(res.status);
  });

  it('left every row of B as it was, and nothing of A points at B’s person', async () => {
    await settle();
    const after = await snapshot();
    expect(after.refs).toEqual(before.refs);
    expect(after.rows).toEqual(before.rows);
  });
});
