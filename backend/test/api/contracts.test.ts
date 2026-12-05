// The shared contracts describe what the API really sends. Strict parsing:
// a field the API sends but the contract does not know fails here, so the
// contract is updated in the same commit as the route.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ApiErrorBody,
  ContactListItem,
  ContactListResponse,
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

  it('error responses', async () => {
    const res = await as(ola).get('/api/contacts/00000000-0000-0000-0000-000000000000').expect(404);
    expect(ApiErrorBody.strict().parse(res.body)).toEqual({
      error: expect.any(String),
      code: 'not_found'
    });
  });
});
