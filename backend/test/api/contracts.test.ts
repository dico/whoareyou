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
  Me
} from '../../../shared/contracts/src/index.ts';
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
  });

  it('error responses', async () => {
    const res = await as(ola).get('/api/contacts/00000000-0000-0000-0000-000000000000').expect(404);
    expect(ApiErrorBody.strict().parse(res.body)).toEqual({
      error: expect.any(String),
      code: 'not_found'
    });
  });
});
