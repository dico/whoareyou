// Test fixtures. Families are made through the real routes (register, invite),
// so the tests start from the same state the app creates. Only the access token
// is minted directly, with the app's own generateAccessToken and a session row of its
// own (authenticate only lets a live session in), which skips the login flow and its 2FA.
import crypto from 'node:crypto';
import request from 'supertest';
import app from '../../src/app.js';
import { config } from '../../src/config/index.js';
import { db } from '../../src/db.js';
import { auditSettled } from '../../src/utils/audit.js';
import { generateAccessToken } from '../../src/utils/session.js';
import { setSetting } from '../../src/utils/settings.js';

export { app, db };

export type Member = {
  id: number;
  uuid: string;
  name: string;
  token: string;
  /** The contact linked to this user in the tenant. */
  contactUuid: string;
};

export type Family = { tenantId: number; members: Member[] };

/**
 * The trusted networks of the whole installation (TRUSTED_IP_RANGES) for one test file. By
 * default where the tests' requests come from, so a right password alone signs in; '' makes
 * every address one from outside. Returns what it was.
 */
export function trustNetworks(ranges = '127.0.0.1, 10.0.0.0/8, 192.168.0.0/16'): string {
  const before = config.trustedIpRanges;
  config.trustedIpRanges = ranges;
  return before;
}

let seq = 0;
const PASSWORD = 'test-passord-123';

/** An access token for `user` with a live session row, as after a login. */
export async function sessionToken(user: { id: number; tenant_id: number }): Promise<string> {
  const sessionId = crypto.randomUUID();
  await db('sessions').insert({
    uuid: sessionId,
    user_id: user.id,
    refresh_token_hash: `test-${sessionId}`,
    device_label: 'Test',
    ip_address: '127.0.0.1',
    is_active: true,
    expires_at: new Date(Date.now() + 86_400_000)
  });
  return generateAccessToken(user, sessionId);
}

/**
 * A tenant whose first name registers (admin) and invites the rest (members with login).
 * Turns open registration on for the test database first.
 */
export async function createFamily(firstNames: string[]): Promise<Family> {
  const tag = `${process.pid}-${Date.now()}-${++seq}`;
  const [ownerName, ...others] = firstNames;
  if (!ownerName) throw new Error('createFamily needs at least one name');

  // Registration is off unless a system admin turns it on (domain/auth/registration.ts).
  await setSetting('registration_enabled', 'true');
  const reg = await request(app)
    .post('/api/auth/register')
    .send({
      email: `${ownerName.toLowerCase()}-${tag}@test.local`,
      password: PASSWORD,
      first_name: ownerName,
      last_name: 'Test',
      tenant_name: `Familie ${tag}`
    });
  if (reg.status !== 201) throw new Error(`register failed: ${reg.status} ${JSON.stringify(reg.body)}`);
  const owner = await db('users').where({ uuid: reg.body.user.uuid }).first();
  const ownerToken = await sessionToken(owner);

  for (const name of others) {
    const res = await request(app)
      .post('/api/auth/invite')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        first_name: name,
        last_name: 'Test',
        email: `${name.toLowerCase()}-${tag}@test.local`,
        password: PASSWORD,
        login_enabled: true
      });
    if (res.status >= 300) throw new Error(`invite failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  const rows = await db('users')
    .join('tenant_members', 'tenant_members.user_id', 'users.id')
    .join('contacts', 'contacts.id', 'tenant_members.linked_contact_id')
    .where('tenant_members.tenant_id', owner.tenant_id)
    .orderBy('users.id')
    .select('users.*', 'contacts.uuid as contact_uuid');

  const members: Member[] = [];
  for (const u of rows) {
    members.push({
      id: u.id,
      uuid: u.uuid,
      name: `${u.first_name} ${u.last_name}`,
      token: await sessionToken(u),
      contactUuid: u.contact_uuid
    });
  }
  // The invitations' security alerts (and their events) are done before the test starts
  await auditSettled();
  return { tenantId: owner.tenant_id, members };
}

/** supertest request authenticated as `member`. */
export function as(member: Member) {
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${member.token}`);
  return {
    get: (url: string) => auth(request(app).get(url)),
    post: (url: string) => auth(request(app).post(url)),
    put: (url: string) => auth(request(app).put(url)),
    patch: (url: string) => auth(request(app).patch(url)),
    delete: (url: string) => auth(request(app).delete(url))
  };
}

/**
 * Notifications are created fire-and-forget after the response is sent.
 * Wait until that background work is done before reading them.
 */
export async function settle(ms = 400): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

export async function notificationsFor(member: Member, type?: string) {
  const q = db('notifications').where({ user_id: member.id }).orderBy('id');
  if (type) q.where({ type });
  return q.select('type', 'title', 'body', 'link');
}
