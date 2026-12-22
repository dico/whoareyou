// An API token locked to addresses works only from them (S-07, docs/security-auth.md
// «API tokens»). The address is req.ip: behind the loopback proxy in the tests it is read
// from X-Forwarded-For (docs/security-network.md «Client IP»).
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiTokens } from '../../src/contracts.ts';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member;

beforeAll(async () => {
  ola = (await createFamily(['Ola'])).members[0]!;
});

afterAll(async () => {
  await db.destroy();
});

async function makeToken(allowed_ips?: string) {
  const res = await as(ola)
    .post('/api/api-tokens')
    .send({ name: 'Agent', scope: 'read', hours: 1, ...(allowed_ips === undefined ? {} : { allowed_ips }) })
    .expect(201);
  return res.body as { token: string; uuid: string; allowed_ips: string | null };
}

const callFrom = (token: string, ip: string) =>
  request(app).get('/api/contacts').set('Authorization', `Bearer ${token}`).set('X-Forwarded-For', ip);

describe('API tokens locked to addresses', () => {
  it('lets a call from an allowed address or range through', async () => {
    const { token, allowed_ips } = await makeToken(' 203.0.113.0/24, 198.51.100.7 ');
    expect(allowed_ips).toBe('203.0.113.0/24, 198.51.100.7');
    expect((await callFrom(token, '203.0.113.42')).status).toBe(200);
    expect((await callFrom(token, '198.51.100.7')).status).toBe(200);
  });

  it('refuses a call from any other address, and logs it as api_token.denied', async () => {
    const { token, uuid } = await makeToken('203.0.113.0/24');
    expect((await callFrom(token, '198.51.100.8')).status).toBe(403);
    await settle();
    const row = await db('api_tokens').where({ uuid }).first();
    expect(row.request_count).toBe(0);
    const denied = await db('audit_log').where({ entity_type: 'api_token', entity_id: row.id, action: 'api_token.denied' });
    expect(denied).toHaveLength(1);
    expect(denied[0].ip_address).toBe('198.51.100.8');
  });

  it('allows every address when the list is empty or left out', async () => {
    for (const list of [undefined, '', '  ']) {
      const { token, allowed_ips } = await makeToken(list);
      expect(allowed_ips).toBeNull();
      expect((await callFrom(token, '198.51.100.9')).status).toBe(200);
    }
  });

  it('refuses a list that is not addresses or IPv4 ranges', async () => {
    for (const list of ['not-an-ip', '2001:db8::/32', '10.0.0.0/33']) {
      const res = await as(ola).post('/api/api-tokens').send({ name: 'X', scope: 'read', hours: 1, allowed_ips: list });
      expect(res.status).toBe(400);
      expect(res.body.fields).toHaveProperty('allowed_ips');
    }
  });

  it('shows the lock and the caller’s own address in the list', async () => {
    const res = await as(ola).get('/api/api-tokens').set('X-Forwarded-For', '203.0.113.99').expect(200);
    const list = ApiTokens.strict().parse(res.body);
    expect(list.client_ip).toBe('203.0.113.99');
    expect(list.tokens.some((t) => t.allowed_ips === '203.0.113.0/24')).toBe(true);
  });
});
