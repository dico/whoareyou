// The user's own account through domain/auth: profile, language, sensitive mode
// and API tokens for AI agents. v1 and v2 use the same routes.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/email.js', async (original) => ({
  ...(await original<typeof import('../../src/services/email.js')>()),
  sendEmail: vi.fn(async () => true)
}));

import {
  AccountSession,
  AccountSessions,
  ApiToken,
  ApiTokenActivity,
  ApiTokenCreated,
  ApiTokens,
  MyTenants,
  Passkeys,
  ProfileSaved,
  SensitiveModeSaved,
  TwoFactorStatus
} from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import jwt from 'jsonwebtoken';
import { config } from '../../src/config/index.js';
import { sendEmail } from '../../src/services/email.js';
import { generateAccessToken } from '../../src/utils/session.js';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';
import request from 'supertest';

const PASSWORD = 'test-passord-123';
let ola: Member, kari: Member;

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

/** Events sent while a test runs (not those of the families made before it). */
const seen: AppEvent[] = [];
const stop = on('*', (event) => {
  seen.push(event);
});
beforeEach(() => {
  seen.length = 0;
});
afterAll(() => stop());

/** A member signed in with a real session row, as after a login. */
async function withSession(member: Member): Promise<{ token: string; sessionId: string }> {
  const user = await db('users').where({ id: member.id }).first();
  const sessionId = `00000000-0000-4000-8000-${String(member.id).padStart(12, '0')}`;
  await db('sessions').where({ uuid: sessionId }).del();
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

describe('profile and language', () => {
  it('saves the name and tells only that user’s screens', async () => {
    const res = await as(ola).put('/api/auth/profile').send({ first_name: ' Ole ', last_name: 'Nordby' }).expect(200);
    const saved = ProfileSaved.extend({ user: ProfileSaved.shape.user.strict() }).strict().parse(res.body);
    expect(saved.user).toMatchObject({ first_name: 'Ole', last_name: 'Nordby' });
    expect(seen.map((e) => [e.type, e.data])).toEqual([['account.changed', { userId: ola.id }]]);

    const me = await as(ola).get('/api/auth/me').expect(200);
    expect(me.body.user.first_name).toBe('Ole');
  });

  it('needs a first name and a free e-mail', async () => {
    const empty = await as(ola).put('/api/auth/profile').send({ first_name: '  ' }).expect(400);
    expect(empty.body.code).toBe('validation');

    const kariEmail = (await db('users').where({ id: kari.id }).first('email')).email;
    await as(ola).put('/api/auth/profile').send({ email: kariEmail, current_password: PASSWORD }).expect(409);
    await as(ola).put('/api/auth/profile').send({ email: 'not-an-email' }).expect(400);
    expect(seen).toEqual([]);
  });

  it('takes a new e-mail only with the password, ends links to the old address and tells it', async () => {
    const mail = vi.mocked(sendEmail);
    const row = () => db('users').where({ id: ola.id }).first('email', 'reset_token_hash', 'email_otp_hash');
    const old = (await row()).email as string;
    const next = `ny-${old}`;
    await db('users').where({ id: ola.id }).update({ reset_token_hash: 'x'.repeat(64), email_otp_hash: 'y'.repeat(64) });
    mail.mockClear();
    for (const current_password of [undefined, 'feil-passord']) {
      const res = await as(ola).put('/api/auth/profile').send({ first_name: 'Tyv', email: next, current_password }).expect(400);
      expect(res.body.fields).toHaveProperty('current_password');
    }
    expect((await row()).email).toBe(old);
    // The same address is no change, and needs none
    await as(ola).put('/api/auth/profile').send({ first_name: 'Ole', email: old }).expect(200);
    expect((await row()).reset_token_hash).toBeTruthy();
    expect(mail).not.toHaveBeenCalled();

    await as(ola).put('/api/auth/profile').send({ email: next, current_password: PASSWORD }).expect(200);
    expect(await row()).toMatchObject({ email: next, reset_token_hash: null, email_otp_hash: null });
    await settle(100);
    expect(mail).toHaveBeenCalledTimes(1);
    const sent = (mail.mock.calls as unknown as [{ to: string; text: string }][])[0]![0];
    expect(sent.to).toBe(old);
    expect(sent.text).toContain('n•••@');
    expect(sent.text).not.toContain(next);
  });

  it('keeps nb or en', async () => {
    await as(kari).patch('/api/auth/language').send({ language: 'en' }).expect(200, { language: 'en' });
    await as(kari).patch('/api/auth/language').send({ language: 'de' }).expect(400);
    expect((await db('users').where({ id: kari.id }).first('language')).language).toBe('en');
    expect(seen.map((e) => e.type)).toEqual(['account.changed']);
  });
});

describe('sensitive mode', () => {
  it('is per session, for four hours unless told otherwise', async () => {
    const { token, sessionId } = await withSession(kari);
    const res = await request(app)
      .post('/api/auth/sensitive-mode')
      .set('Authorization', `Bearer ${token}`)
      .send({ enabled: true })
      .expect(200);
    const saved = SensitiveModeSaved.strict().parse(res.body);
    expect(saved.show_sensitive).toBe(true);
    const hours = (new Date(saved.sensitive_until ?? 0).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(3.9);
    expect(hours).toBeLessThanOrEqual(4);

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.user.show_sensitive).toBe(true);

    await request(app)
      .post('/api/auth/sensitive-mode')
      .set('Authorization', `Bearer ${token}`)
      .send({ enabled: false })
      .expect(200, { show_sensitive: false, sensitive_until: null });
    expect((await db('sessions').where({ uuid: sessionId }).first()).show_sensitive_until).toBeNull();
  });

  it('needs a session: a token without one does not get in at all', async () => {
    const bare = jwt.sign({ userId: kari.id }, config.jwt.secret, { expiresIn: '5m' });
    await request(app)
      .post('/api/auth/sensitive-mode')
      .set('Authorization', `Bearer ${bare}`)
      .send({ enabled: true })
      .expect(401);
  });
});

describe('API tokens for AI agents', () => {
  it('shows the token once, lists it without it, and revokes it', async () => {
    const res = await as(ola)
      .post('/api/api-tokens')
      .send({ name: 'Claude Code', scope: 'read', hours: 4 })
      .expect(201);
    const created = ApiTokenCreated.strict().parse(res.body);
    expect(created.token).toMatch(/^way_/);
    expect(created).toMatchObject({ name: 'Claude Code', scope: 'read', status: 'active', request_count: 0 });
    expect(seen.map((e) => [e.type, e.data])).toEqual([['account.changed', { userId: ola.id }]]);

    const list = ApiTokens.extend({ tokens: ApiToken.strict().array() })
      .strict()
      .parse((await as(ola).get('/api/api-tokens').expect(200)).body);
    expect(list.tokens.map((t) => t.uuid)).toContain(created.uuid);
    expect(JSON.stringify(list)).not.toContain(created.token);
    expect(list).toMatchObject({ lifetimes: [1, 4, 24, 168], scopes: ['read', 'write'] });

    // The token works, within its scope.
    const agent = (r: request.Test) => r.set('Authorization', `Bearer ${created.token}`);
    await agent(request(app).get('/api/contacts?limit=1')).expect(200);
    await agent(request(app).post('/api/contacts').send({ first_name: 'Ny' })).expect(403);
    await agent(request(app).get('/api/api-tokens')).expect(403);

    const activity = ApiTokenActivity.strict().parse(
      (await as(ola).get(`/api/api-tokens/${created.uuid}/activity`).expect(200)).body
    );
    expect(activity.activity.map((a) => a.action)).toContain('api_token.create');

    await as(ola).post(`/api/api-tokens/${created.uuid}/revoke`).expect(200);
    await agent(request(app).get('/api/contacts?limit=1')).expect(401);
    const after = (await as(ola).get('/api/api-tokens').expect(200)).body.tokens.find(
      (t: { uuid: string }) => t.uuid === created.uuid
    );
    expect(after.status).toBe('revoked');
  });

  it('only allows the offered scopes and lifetimes, and only for admins', async () => {
    await as(ola).post('/api/api-tokens').send({ name: 'X', scope: 'admin', hours: 4 }).expect(400);
    await as(ola).post('/api/api-tokens').send({ name: 'X', scope: 'read', hours: 1000 }).expect(400);
    await as(ola).post('/api/api-tokens').send({ name: ' ', scope: 'read', hours: 4 }).expect(400);
    await as(kari).get('/api/api-tokens').expect(403);
    await as(kari).post('/api/api-tokens').send({ name: 'X', scope: 'read', hours: 4 }).expect(403);
  });

  it('cannot be seen or revoked by someone else', async () => {
    const res = await as(ola).post('/api/api-tokens').send({ name: 'Mine', scope: 'write', hours: 1 }).expect(201);
    const [other] = (await createFamily(['Fremmed'])).members as [Member];
    await as(other).post(`/api/api-tokens/${res.body.uuid}/revoke`).expect(404);
    await as(other).get(`/api/api-tokens/${res.body.uuid}/activity`).expect(404);
  });
});

describe('security and households match the contracts', () => {
  it('GET /api/auth/sessions marks this device', async () => {
    const { token, sessionId } = await withSession(ola);
    const res = await request(app).get('/api/auth/sessions').set('Authorization', `Bearer ${token}`).expect(200);
    const { sessions } = AccountSessions.extend({ sessions: AccountSession.strict().array() }).strict().parse(res.body);
    expect(sessions.find((s) => s.uuid === sessionId)?.is_current).toBe(true);
  });

  it('GET /api/auth/2fa/status, /passkeys and /my-tenants', async () => {
    expect(TwoFactorStatus.strict().parse((await as(ola).get('/api/auth/2fa/status').expect(200)).body)).toEqual({
      enabled: false
    });
    expect(Passkeys.strict().parse((await as(ola).get('/api/auth/passkeys').expect(200)).body)).toEqual({
      passkeys: []
    });
    const tenants = MyTenants.extend({ tenants: MyTenants.shape.tenants.element.strict().array() })
      .strict()
      .parse((await as(kari).get('/api/auth/my-tenants').expect(200)).body);
    expect(tenants.tenants).toHaveLength(1);
    expect(tenants.tenants[0]?.role).toBe('member');
    expect(tenants.current_uuid).toBe(tenants.tenants[0]?.uuid);
  });
});
