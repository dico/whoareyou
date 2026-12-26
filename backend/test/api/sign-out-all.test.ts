// «Logg ut alle» for a household's admins and for system admins (domain/auth/sessions.ts),
// a user's own login history (domain/auth/audit-log.ts loginHistory), the audit rows for
// passkeys, trusted networks, export, portal guests and info screens, and the log keeping
// its rows when a household is deleted (migration 132). The installation-wide sign-out ends
// every session in the test database, so it runs last in this file (files run one at a time).
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LoginAttempt, LoginHistory, SessionsEnded } from '../../../shared/contracts/src/index.ts';
import { config } from '../../src/config/index.js';
import { generateAccessToken } from '../../src/utils/session.js';
import { app, as, createFamily, db, settle, trustNetworks, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';

let ola: Member, kari: Member, per: Member;

beforeAll(async () => {
  trustNetworks();
  config.portal.enabled = true;
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  [per] = (await createFamily(['Per'])).members as [Member];
});

afterAll(async () => {
  config.portal.enabled = false;
  await db.destroy();
});

async function withSession(member: Member): Promise<{ token: string; sessionId: string }> {
  const user = await db('users').where({ id: member.id }).first();
  const sessionId = crypto.randomUUID();
  await db('sessions').insert({
    uuid: sessionId,
    user_id: member.id,
    refresh_token_hash: `test-${sessionId}`,
    device_label: 'Test',
    ip_address: '127.0.0.1',
    is_active: true,
    expires_at: new Date(Date.now() + 86_400_000)
  });
  return { token: generateAccessToken(user, sessionId), sessionId };
}

const live = async (sessionId: string) =>
  Boolean((await db('sessions').where({ uuid: sessionId }).first('is_active')).is_active);

/** A portal guest of the creator's home household, signed in on one device. */
async function guestDevice(creator: Member): Promise<string> {
  const tenantId = (await db('users').where({ id: creator.id }).first('tenant_id')).tenant_id as number;
  const [guestId] = await db('portal_guests').insert({
    uuid: crypto.randomUUID(),
    tenant_id: tenantId,
    display_name: 'Besta',
    is_active: true,
    created_by: creator.id
  });
  const uuid = crypto.randomUUID();
  await db('portal_sessions').insert({
    uuid,
    portal_guest_id: guestId,
    refresh_token_hash: crypto.randomBytes(32).toString('hex'),
    is_active: true,
    expires_at: new Date(Date.now() + 86_400_000)
  });
  return uuid;
}
const guestLive = async (uuid: string) =>
  Boolean((await db('portal_sessions').where({ uuid }).first('is_active')).is_active);

const lastAudit = (userId: number, action: string) =>
  db('audit_log').where({ user_id: userId, action }).orderBy('id', 'desc').first('details', 'tenant_id');
const detailsOf = (row: { details: unknown } | undefined) =>
  (typeof row?.details === 'string' ? JSON.parse(row.details) : row?.details) as Record<string, unknown>;

let addressSeq = 0;
const freshAddress = () => {
  addressSeq += 1;
  return { 'X-Forwarded-For': `10.89.${Math.floor(addressSeq / 200)}.${(addressSeq % 200) + 1}` };
};

describe('«Logg ut alle» in the household', () => {
  it('is for the household’s admins', async () => {
    await as(kari).delete('/api/auth/tenant-sessions').expect(403);
  });

  it('ends every member’s sessions and the guests’, but not your own, and not another household’s', async () => {
    const mine = await withSession(ola);
    const olasOther = await withSession(ola);
    const karis = await withSession(kari);
    const pers = await withSession(per);
    const guest = await guestDevice(ola);
    const otherGuest = await guestDevice(per);

    const res = await request(app)
      .delete('/api/auth/tenant-sessions')
      .set('Authorization', `Bearer ${mine.token}`)
      .expect(200);
    const ended = SessionsEnded.strict().parse(res.body);
    expect(ended.sessions).toBeGreaterThanOrEqual(2);
    expect(ended.guests).toBe(1);

    expect(await live(mine.sessionId)).toBe(true);
    expect(await live(olasOther.sessionId)).toBe(false);
    expect(await live(karis.sessionId)).toBe(false);
    expect(await live(pers.sessionId)).toBe(true);
    expect(await guestLive(guest)).toBe(false);
    expect(await guestLive(otherGuest)).toBe(true);

    // The caller goes on; Kari's token stops at once.
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${mine.token}`).expect(200);
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${karis.token}`).expect(401);

    await settle(100);
    expect(detailsOf(await lastAudit(ola.id, 'session.revoke_all'))).toMatchObject({
      scope: 'household',
      count: ended.sessions,
      guests: 1
    });
  });
});

describe('own login history', () => {
  it('shows one’s own sign-ins and failures, not another’s', async () => {
    const email = (await db('users').where({ id: per.id }).first('email')).email as string;
    await request(app).post('/api/auth/login').set(freshAddress()).send({ email, password: 'feil-passord' }).expect(401);
    await request(app).post('/api/auth/login').set(freshAddress()).send({ email, password: PASSWORD }).expect(200);
    await settle(100);

    const per2 = await withSession(per);
    const res = await request(app)
      .get('/api/auth/login-history')
      .set('Authorization', `Bearer ${per2.token}`)
      .expect(200);
    const history = LoginHistory.extend({ attempts: LoginAttempt.strict().array() }).strict().parse(res.body);
    expect(history.attempts[0]).toMatchObject({ ok: true, method: 'password', reason: null });
    expect(history.attempts[1]).toMatchObject({ ok: false, method: null, reason: 'bad_password' });

    const olas = await withSession(ola);
    const mineRes = await request(app)
      .get('/api/auth/login-history')
      .set('Authorization', `Bearer ${olas.token}`)
      .expect(200);
    expect(mineRes.body.attempts.some((a: { reason: string | null }) => a.reason === 'bad_password')).toBe(false);
  });
});

describe('the audit log', () => {
  it('records a passkey removed, trusted networks, export encryption, a portal guest and an info screen', async () => {
    const olas = await withSession(ola);
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${olas.token}`);

    const [passkeyId] = await db('passkeys').insert({
      user_id: ola.id,
      credential_id: crypto.randomUUID(),
      public_key: 'x',
      counter: 0,
      transports: '[]',
      device_name: 'Chrome på Windows'
    });
    await auth(request(app).delete(`/api/auth/passkeys/${passkeyId}`)).expect(200);
    await auth(request(app).put('/api/auth/tenant/security')).send({ trusted_ip_ranges: '' }).expect(200);
    await auth(request(app).put('/api/export/encryption')).send({ password: '' }).expect(200);
    const guest = (
      await auth(request(app).post('/api/portal-admin/guests')).send({ display_name: 'Bestefar' }).expect(201)
    ).body.uuid as string;
    await auth(request(app).delete(`/api/portal-admin/guests/${guest}`)).expect(200);
    const contact = (await auth(request(app).post('/api/contacts')).send({ first_name: 'Ella' }).expect(201)).body
      .contact.uuid as string;
    const screen = (
      await auth(request(app).post('/api/signage')).send({ name: 'Kjøkken', contact_uuids: [contact] }).expect(201)
    ).body.screen.uuid as string;
    await auth(request(app).post(`/api/signage/${screen}/regenerate-token`)).expect(200);
    await auth(request(app).delete(`/api/signage/${screen}`)).expect(200);
    await settle(100);

    expect(detailsOf(await lastAudit(ola.id, 'passkey.remove'))).toMatchObject({ name: 'Chrome på Windows' });
    expect(await lastAudit(ola.id, 'household.security')).toBeTruthy();
    expect(detailsOf(await lastAudit(ola.id, 'export.encryption'))).toMatchObject({ enabled: false });
    expect(detailsOf(await lastAudit(ola.id, 'portal.guest.create'))).toMatchObject({ guest_uuid: guest });
    expect(detailsOf(await lastAudit(ola.id, 'portal.guest.delete'))).toMatchObject({ guest_uuid: guest });
    expect(detailsOf(await lastAudit(ola.id, 'signage.create'))).toMatchObject({ screen_uuid: screen });
    expect(await lastAudit(ola.id, 'signage.token')).toBeTruthy();
    expect(await lastAudit(ola.id, 'signage.delete')).toBeTruthy();
  });

  it('keeps a deleted household’s rows, saying who and where', async () => {
    const [gone] = (await createFamily(['Borte'])).members as [Member];
    const goneTenant = (await db('users').where({ id: gone.id }).first('tenant_id')).tenant_id as number;
    const email = (await db('users').where({ id: gone.id }).first('email')).email as string;
    await request(app).post('/api/auth/login').set(freshAddress()).send({ email, password: 'feil' }).expect(401);
    await settle(100);
    const row = await db('audit_log').where({ user_id: gone.id, action: 'login.fail' }).first('id');

    await db('users').where({ id: ola.id }).update({ is_system_admin: true });
    const olas = await withSession(ola);
    const uuid = (await db('tenants').where({ id: goneTenant }).first('uuid')).uuid as string;
    await request(app)
      .post(`/api/system/tenants/${uuid}/delete`)
      .set('Authorization', `Bearer ${olas.token}`)
      .send({ admin_password: PASSWORD })
      .expect(200);

    const kept = await db('audit_log').where({ id: row.id }).first('user_id', 'tenant_id', 'details');
    expect(kept).toMatchObject({ user_id: null, tenant_id: null });
    expect(detailsOf(kept)).toMatchObject({ email, reason: 'bad_password' });
    await db('users').where({ id: ola.id }).update({ is_system_admin: false });
  });
});

describe('«Logg ut alle» in the installation', () => {
  it('is for system admins, and ends everyone’s sessions but your own', async () => {
    // (Kari's first session ended with the household's above.)
    const karis = await withSession(kari);
    await request(app).delete('/api/system/sessions').set('Authorization', `Bearer ${karis.token}`).expect(403);
    const olaAsMember = await withSession(ola);
    await request(app)
      .delete('/api/system/sessions')
      .set('Authorization', `Bearer ${olaAsMember.token}`)
      .expect(403);

    await db('users').where({ id: ola.id }).update({ is_system_admin: true });
    const mine = await withSession(ola);
    const pers = await withSession(per);
    const guest = await guestDevice(per);

    const res = await request(app)
      .delete('/api/system/sessions')
      .set('Authorization', `Bearer ${mine.token}`)
      .expect(200);
    const ended = SessionsEnded.strict().parse(res.body);
    expect(ended.sessions).toBeGreaterThanOrEqual(1);
    expect(ended.guests).toBeGreaterThanOrEqual(1);
    expect(await live(mine.sessionId)).toBe(true);
    expect(await live(pers.sessionId)).toBe(false);
    expect(await guestLive(guest)).toBe(false);

    await settle(100);
    expect(detailsOf(await lastAudit(ola.id, 'session.revoke_all'))).toMatchObject({ scope: 'system' });
  });
});
