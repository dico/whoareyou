// The shared contracts describe what the API really sends. Strict parsing:
// a field the API sends but the contract does not know fails here, so the
// contract is updated in the same commit as the route.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ApiErrorBody,
  ContactListItem,
  ContactListResponse,
  GlobalSearchResponse,
  HealthResponse,
  Me,
  NotificationFeed,
  NotificationOverride,
  NotificationOverrides,
  NotificationPref,
  NotificationPrefSaved,
  NotificationPrefs
} from '../../../shared/contracts/src/index.ts';
import { tryCreateNotification } from '../../src/utils/notification-prefs.js';
import request from 'supertest';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;

beforeAll(async () => {
  [ola] = (await createFamily(['Ola'])).members as [Member];
});

afterAll(async () => {
  await db.destroy();
});

describe('contracts match the API', () => {
  it('GET /api/health', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(() => HealthResponse.strict().parse(res.body)).not.toThrow();
  });

  it('GET /api/auth/me', async () => {
    const res = await as(ola).get('/api/auth/me').expect(200);
    const me = Me.extend({ user: Me.shape.user.strict() }).strict().parse(res.body);
    expect(me.user).toMatchObject({ first_name: 'Ola', role: 'admin', show_sensitive: false });
    expect(me.user.linked_contact_uuid).toBe(ola.contactUuid);
  });

  it('GET /api/contacts', async () => {
    await as(ola)
      .post('/api/contacts')
      .send({ first_name: 'Mats', nickname: 'Matsen', birth_day: 3, birth_month: 12 })
      .expect(201);
    const res = await as(ola).get('/api/contacts?limit=10').expect(200);

    const list = ContactListResponse.extend({
      contacts: ContactListItem.strict().array(),
      pagination: ContactListResponse.shape.pagination.strict()
    })
      .strict()
      .parse(res.body);
    const mats = list.contacts.find((c) => c.first_name === 'Mats');
    expect(mats).toMatchObject({ nickname: 'Matsen', is_favorite: false, visibility: 'shared' });
    expect(list.pagination).toMatchObject({ page: 1, limit: 10 });
  });

  it('GET /api/contacts/search/global', async () => {
    const mats = await as(ola).get('/api/contacts?search=Mats').expect(200);
    const matsUuid = mats.body.contacts[0].uuid as string;
    await as(ola)
      .post('/api/posts')
      .send({ body: 'Mats lærte å sykle', about_contact_uuid: matsUuid })
      .expect(201);
    await as(ola).post('/api/companies').send({ name: 'Matsklubben', type: 'club' }).expect(201);

    const res = await as(ola).get('/api/contacts/search/global?q=Mats').expect(200);
    const found = GlobalSearchResponse.extend({
      contacts: GlobalSearchResponse.shape.contacts.element.strict().array(),
      posts: GlobalSearchResponse.shape.posts.element
        .extend({ about: GlobalSearchResponse.shape.posts.element.shape.about.unwrap().strict().nullable() })
        .strict()
        .array(),
      companies: GlobalSearchResponse.shape.companies.element.strict().array()
    })
      .strict()
      .parse(res.body);
    expect(found.contacts.map((c) => c.first_name)).toContain('Mats');
    expect(found.posts[0]).toMatchObject({ body: 'Mats lærte å sykle', about: { uuid: matsUuid } });
    expect(found.companies[0]).toMatchObject({ name: 'Matsklubben', type: 'club' });

    const short = await as(ola).get('/api/contacts/search/global?q=M').expect(200);
    expect(short.body).toEqual({ contacts: [], posts: [], companies: [] });

    // Someone calls: the number, written any way, finds who has it, and says which number.
    const types = (await as(ola).get('/api/contacts/field-types/list')).body.types as {
      id: number;
      name: string;
    }[];
    const phone = types.find((t) => t.name === 'phone')!;
    await as(ola)
      .post(`/api/contacts/${matsUuid}/fields`)
      .send({ field_type_id: phone.id, value: '912 34 567' })
      .expect(201);
    for (const q of ['+47 91234567', '91234567', '912 34', '0047 912 34 567']) {
      const byNumber = await as(ola)
        .get(`/api/contacts/search/global?q=${encodeURIComponent(q)}`)
        .expect(200);
      expect(byNumber.body.contacts, q).toMatchObject([{ uuid: matsUuid, matched: '912 34 567' }]);
    }
    const other = await as(ola).get('/api/contacts/search/global?q=99999999').expect(200);
    expect(other.body.contacts).toEqual([]);
  });

  it('notifications: the list, the feed, rules and overrides', async () => {
    const tenantId = (await db('users').where({ id: ola.id }).first('tenant_id')).tenant_id as number;
    await tryCreateNotification(ola.id, tenantId, 'reminder', { title: 'Ring tannlegen', body: '', link: '/' });

    const feed = await as(ola).get('/api/notifications/feed').expect(200);
    NotificationFeed.extend({
      notifications: NotificationFeed.shape.notifications.element.strict().array()
    })
      .strict()
      .parse(feed.body);
    expect(feed.body).toMatchObject({ unread: 1, notifications: [{ title: 'Ring tannlegen', is_read: false }] });

    const prefs = await as(ola).get('/api/notifications/prefs').expect(200);
    NotificationPrefs.extend({ prefs: NotificationPref.strict().array() }).strict().parse(prefs.body);
    const saved = await as(ola).put('/api/notifications/prefs/birthday').send({ scope: 'all' }).expect(200);
    NotificationPrefSaved.extend({ pref: NotificationPref.strict() }).strict().parse(saved.body);

    const contact = await as(ola).post('/api/contacts').send({ first_name: 'Varsel', last_name: 'Person' }).expect(201);
    await as(ola)
      .post('/api/notifications/overrides')
      .send({ contact_uuid: contact.body.contact.uuid, type: 'birthday', mode: 'never' })
      .expect(201);
    const overrides = await as(ola).get('/api/notifications/overrides').expect(200);
    NotificationOverrides.extend({ overrides: NotificationOverride.strict().array() }).strict().parse(overrides.body);
  });

  it('error responses', async () => {
    const res = await as(ola).get('/api/contacts/00000000-0000-0000-0000-000000000000').expect(404);
    expect(ApiErrorBody.strict().parse(res.body)).toEqual({
      error: expect.any(String),
      code: 'not_found'
    });
  });
});
