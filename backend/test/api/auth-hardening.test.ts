// Signing in leaves a trace and has limits: the time an unknown address takes, the audit
// log for every way in and out, the limit on routes that check a password, and the
// authenticator app's codes (five wrong ones lock them, and one code works once).
// @ts-expect-error bcrypt has no types here (@types/bcrypt is not installed); only spied on
import bcrypt from 'bcrypt';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/email.js', async (original) => ({
  ...(await original<typeof import('../../src/services/email.js')>()),
  sendEmail: vi.fn(async () => true)
}));

import { getSetting, setSetting } from '../../src/utils/settings.js';
import { app, createFamily, db, sessionToken, settle, trustNetworks, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';

let ola: Member, kari: Member, per: Member;
let resetBefore: string | null;

beforeAll(async () => {
  trustNetworks();
  const family = await createFamily(['Ola', 'Kari', 'Per']);
  [ola, kari, per] = family.members as [Member, Member, Member];
  resetBefore = (await getSetting('password_reset_enabled')) as string | null;
});

afterAll(async () => {
  await setSetting('password_reset_enabled', resetBefore ?? 'false');
  await db.destroy();
});

let addressSeq = 0;
function freshAddress() {
  addressSeq += 1;
  return { 'X-Forwarded-For': `10.55.${Math.floor(addressSeq / 200)}.${(addressSeq % 200) + 1}` };
}
const emailOf = async (m: Member) => (await db('users').where({ id: m.id }).first('email')).email as string;
const login = (email: string, password: string) =>
  request(app).post('/api/auth/login').set(freshAddress()).send({ email, password });
const audits = (action: string, userId: number | null) =>
  db('audit_log')
    .where({ action })
    .modify((q) => (userId === null ? q.whereNull('user_id') : q.where({ user_id: userId })))
    .orderBy('id')
    .select('details') as Promise<{ details: unknown }[]>;
const detailsOf = (row: { details: unknown }) =>
  (typeof row.details === 'string' ? JSON.parse(row.details) : row.details) as Record<string, string | undefined>;

describe('an unknown address', () => {
  it('is compared against a hash all the same, so it takes as long as a wrong password', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');
    try {
      await login(`ingen-${Date.now()}@test.local`, PASSWORD).expect(401);
      expect(compare).toHaveBeenCalledTimes(1);
    } finally {
      compare.mockRestore();
    }
  });
});

describe('the audit log', () => {
  it('has the password reset, asked for and used', async () => {
    await setSetting('password_reset_enabled', 'true');
    const email = await emailOf(per);
    await request(app).post('/api/auth/forgot-password').set(freshAddress()).send({ email }).expect(200);
    await request(app).post('/api/auth/forgot-password').set(freshAddress()).send({ email: 'ingen@test.local' }).expect(200);
    // The link's token, made known for the test
    const token = 'a'.repeat(64);
    const hash = (await import('node:crypto')).createHash('sha256').update(token).digest('hex');
    await db('users')
      .where({ id: per.id })
      .update({ reset_token_hash: hash, reset_token_expires: new Date(Date.now() + 60_000) });
    await request(app)
      .post('/api/auth/reset-password')
      .set(freshAddress())
      .send({ token, password: PASSWORD })
      .expect(200);
    await settle(200);
    expect((await audits('password.reset.request', per.id)).length).toBe(1);
    const unknown = await audits('password.reset.request', null);
    expect(unknown.some((r) => detailsOf(r).email === 'ingen@test.local')).toBe(true);
    expect((await audits('password.reset.apply', per.id)).length).toBe(1);
  });

  it('has signing out and ending sessions', async () => {
    const res = await login(await emailOf(kari), PASSWORD).expect(200);
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0]?.split(';')[0] ?? '';
    await request(app).post('/api/auth/logout').set('Cookie', cookie).set('X-Requested-With', 'fetch').expect(200);
    await settle(200);
    expect((await audits('logout', kari.id)).length).toBe(1);

    const other = await login(await emailOf(kari), PASSWORD).expect(200);
    const sessionUuid = (await db('sessions').where({ user_id: kari.id, is_active: true }).orderBy('id', 'desc').first('uuid')).uuid;
    const current = await sessionToken(await db('users').where({ id: kari.id }).first());
    await request(app).delete(`/api/auth/sessions/${sessionUuid}`).set('Authorization', `Bearer ${current}`).expect(200);
    await request(app).delete('/api/auth/sessions').set('Authorization', `Bearer ${current}`).expect(200);
    await settle(200);
    expect((await audits('session.revoke', kari.id)).length).toBe(2);
    expect(other.headers['set-cookie']).toBeTruthy();
  });
});

describe('routes that check your password', () => {
  it.each(['/api/auth/2fa/disable', '/api/auth/change-password'])('%s has the login limit', async (url) => {
    const address = { 'X-Forwarded-For': `10.56.${url.length}.1` };
    let last = 0;
    for (let i = 0; i < 21; i++) {
      last = (await request(app).post(url).set(address).set('Authorization', `Bearer ${ola.token}`).send({})).status;
    }
    expect(last).toBe(429);
  });
});

describe('wrong passwords for one address', () => {
  it('lock it after ten, from any IP, and the same for an address with no account', async () => {
    const email = await emailOf(per);
    for (let i = 0; i < 10; i++) expect((await login(email, 'feil-passord')).status).toBe(401);
    expect((await login(email, PASSWORD)).status).toBe(429);

    const nobody = 'ingen-konto@example.com';
    for (let i = 0; i < 10; i++) expect((await login(nobody, 'feil-passord')).status).toBe(401);
    expect((await login(nobody, 'feil-passord')).status).toBe(429);
  });

  it('start over after the right password', async () => {
    const email = await emailOf(kari);
    for (let i = 0; i < 9; i++) await login(email, 'feil-passord');
    expect((await login(email, PASSWORD)).status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await login(email, 'feil-passord')).status).toBe(401);
  });
});

describe('codes from the authenticator app', () => {
  const secret = new OTPAuth.Secret();
  const totp = new OTPAuth.TOTP({ secret, digits: 6, period: 30 });
  const challenge = async () => {
    const res = await login(await emailOf(ola), PASSWORD).expect(200);
    if (!res.body.requires_2fa) throw new Error(`expected the two-factor step: ${JSON.stringify(res.body)}`);
    return res.body.challengeToken as string;
  };
  const verify = async (challengeToken: string, code: string) =>
    request(app).post('/api/auth/2fa/verify').set(freshAddress()).send({ challengeToken, code });

  let home: string;
  beforeAll(async () => {
    home = trustNetworks('');
    await db('users').where({ id: ola.id }).update({ totp_enabled: true, totp_secret: secret.base32 });
  });
  afterAll(async () => {
    trustNetworks(home);
    await db('users').where({ id: ola.id }).update({ totp_enabled: false, totp_secret: null });
  });

  it('sign in once per code, and both are in the audit log', async () => {
    const code = totp.generate();
    expect((await verify(await challenge(), code)).status).toBe(200);
    expect((await verify(await challenge(), code)).status).toBe(401);
    await settle(200);
    const success = await audits('login.success', ola.id);
    expect(success.some((r) => detailsOf(r).method === 'password+totp')).toBe(true);
    const failed = await audits('login.fail', ola.id);
    expect(failed.some((r) => detailsOf(r).reason === 'totp_reused')).toBe(true);
  });

  it('are locked after five wrong ones, whatever challenge comes next', async () => {
    const first = await challenge();
    for (let i = 0; i < 5; i++) expect((await verify(first, '000000')).status).toBe(401);
    const next = await challenge();
    const right = new OTPAuth.TOTP({ secret, digits: 6, period: 30 }).generate({ timestamp: Date.now() + 30_000 });
    expect((await verify(next, right)).status).toBe(429);
    await settle(200);
    const failed = await audits('login.fail', ola.id);
    expect(failed.filter((r) => detailsOf(r).reason?.startsWith('bad_totp')).length).toBe(5);
  });
});
