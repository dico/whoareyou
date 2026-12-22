// The access log (S-10, docs/security.md «Access log»): a call with a login or an AI token
// gives one row with the route's pattern and the ids, never the body; admins fetch it per
// account or token and period, only in their own household; rows older than 12 months go.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessLogActors, AccessLogExport } from '../../src/contracts.ts';
import { cleanAccessLog, flushAccessLog, readsSince } from '../../src/platform/access-log.ts';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';

let mor: Member;
let far: Member;
let other: Member;
const started = new Date(Date.now() - 60_000).toISOString();
const until = () => new Date(Date.now() + 60_000).toISOString();

beforeAll(async () => {
  [mor, far] = (await createFamily(['Mor', 'Far'])).members as [Member, Member];
  other = (await createFamily(['Annen'])).members[0]!;
});

afterAll(async () => {
  await flushAccessLog();
  await db.destroy();
});

async function rowsOf(where: Record<string, unknown>) {
  await settle(100);
  await flushAccessLog();
  return db('access_log').where(where).orderBy('id');
}

describe('access log', () => {
  it('gives one row per read, with the pattern and the ids, never the body or the query', async () => {
    await as(mor).get(`/api/contacts/${far.contactUuid}?secret=abc`).expect(200);
    const rows = await rowsOf({ user_id: mor.id, route: '/api/contacts/:uuid' });
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.method).toBe('GET');
    expect(row.status).toBe(200);
    expect(row.api_token_id).toBeNull();
    const params = typeof row.params === 'string' ? JSON.parse(row.params) : row.params;
    expect(params).toEqual({ uuid: far.contactUuid });
    expect(JSON.stringify(row)).not.toContain('secret');
    expect(JSON.stringify(row)).not.toContain('Far Test');
  });

  it('keeps the pattern and ids when the answer is an error', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    await as(mor).get(`/api/contacts/${missing}`).expect(404);
    const [row] = await rowsOf({ user_id: mor.id, status: 404 });
    expect(row.route).toBe('/api/contacts/:uuid');
    const params = typeof row.params === 'string' ? JSON.parse(row.params) : row.params;
    expect(params).toEqual({ uuid: missing });
  });

  it('counts the rows of a list', async () => {
    await as(mor).get('/api/contacts').expect(200);
    const [row] = await rowsOf({ user_id: mor.id, route: '/api/contacts' });
    expect(row.row_count).toBeGreaterThanOrEqual(2);
  });

  it('names the AI token a call was made with', async () => {
    const made = await as(mor).post('/api/api-tokens').send({ name: 'Agent', scope: 'read', hours: 1 }).expect(201);
    await request(app).get('/api/contacts').set('Authorization', `Bearer ${made.body.token}`).expect(200);
    const token = await db('api_tokens').where({ uuid: made.body.uuid }).first();
    const rows = await rowsOf({ api_token_id: token.id });
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(mor.id);
    expect(rows[0].route).toBe('/api/contacts');
    expect(await readsSince({ tokenId: token.id }, new Date(started))).toMatchObject({ requests: 1 });
    expect((await readsSince({ userId: mor.id }, new Date(started))).requests).toBeGreaterThanOrEqual(3);
  });

  it('writes nothing for a call without a login', async () => {
    const before = (await rowsOf({})).length;
    await request(app).get('/api/contacts').expect(401);
    expect((await rowsOf({})).length).toBe(before);
  });
});

describe('fetching it', () => {
  const query = (id: string, kind = 'user') =>
    `kind=${kind}&id=${id}&from=${encodeURIComponent(started)}&to=${encodeURIComponent(until())}`;

  it('is for the household admin only', async () => {
    await as(far).get(`/api/auth/tenant/access-log?${query(mor.uuid)}`).expect(403);
    await as(far).get('/api/auth/tenant/access-log/actors').expect(403);
    await as(mor).get(`/api/system/access-log?${query(mor.uuid)}`).expect(403);
  });

  it('gives the admin an account’s reads, its token’s named', async () => {
    const actors = AccessLogActors.parse((await as(mor).get('/api/auth/tenant/access-log/actors').expect(200)).body);
    expect(actors.actors.map((a) => a.name)).toEqual(expect.arrayContaining(['Mor Test', 'Far Test', 'Agent']));
    expect(actors.actors.map((a) => a.name)).not.toContain('Annen Test');

    const res = await as(mor).get(`/api/auth/tenant/access-log?${query(mor.uuid)}`).expect(200);
    const log = AccessLogExport.parse(res.body);
    expect(log.truncated).toBe(false);
    const read = log.rows.find((r) => r.route === '/api/contacts/:uuid' && r.status === 200);
    expect(read).toMatchObject({ user: 'Mor Test', method: 'GET', ids: `uuid=${far.contactUuid}`, token: null });
    expect(log.rows.some((r) => r.token === 'Agent')).toBe(true);
  });

  it('keeps households apart', async () => {
    await as(other).get('/api/contacts').expect(200);
    await as(mor).get(`/api/auth/tenant/access-log?${query(other.uuid)}`).expect(404);
    await as(other).get(`/api/auth/tenant/access-log?${query(mor.uuid)}`).expect(404);
  });

  it('gives a system admin every household', async () => {
    await db('users').where({ id: other.id }).update({ is_system_admin: true });
    const res = await as(other).get(`/api/system/access-log?${query(mor.uuid)}`).expect(200);
    expect(AccessLogExport.parse(res.body).rows.length).toBeGreaterThanOrEqual(3);
    await db('users').where({ id: other.id }).update({ is_system_admin: false });
  });

  it('refuses a period that ends before it starts', async () => {
    const bad = `kind=user&id=${mor.uuid}&from=${encodeURIComponent(until())}&to=${encodeURIComponent(started)}`;
    await as(mor).get(`/api/auth/tenant/access-log?${bad}`).expect(400);
  });
});

describe('cleanup', () => {
  it('removes rows older than 12 months and keeps the rest', async () => {
    const at = (months: number) => {
      const d = new Date();
      d.setMonth(d.getMonth() - months);
      return d;
    };
    const base = { user_id: mor.id, method: 'GET', route: '/api/test-cleanup', status: 200 };
    await db('access_log').insert([
      { ...base, created_at: at(13) },
      { ...base, created_at: at(11) }
    ]);
    expect(await cleanAccessLog()).toBeGreaterThanOrEqual(1);
    const left = await db('access_log').where({ route: '/api/test-cleanup' });
    expect(left).toHaveLength(1);
    expect(new Date(left[0].created_at).getTime()).toBeGreaterThan(at(12).getTime());
  });
});
