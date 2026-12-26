// The limits on guessing at sign-in hold per account, whatever way the guesses come: other
// spellings MySQL takes for the same address, many at once, or a new e-mail code each time
// (utils/login-guard.js, utils/email-login-code.js). And lawful sign-in still works.
import crypto from 'node:crypto';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/email.js', async (original) => ({
  ...(await original<typeof import('../../src/services/email.js')>()),
  getSmtpConfig: vi.fn(async () => ({ host: 'smtp.example.com' })),
  sendEmail: vi.fn(async () => true)
}));

import { config } from '../../src/config/index.js';
import { sendEmail } from '../../src/services/email.js';
import { app, createFamily, db, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';
const mail = vi.mocked(sendEmail);
let kari: Member, per: Member, ola: Member, eva: Member, liv: Member;
const trustedBefore = config.trustedIpRanges;

beforeAll(async () => {
  [ola, kari, per, eva, liv] = (await createFamily(['Ola', 'Kari', 'Per', 'Eva', 'Liv'])).members as [
    Member,
    Member,
    Member,
    Member,
    Member
  ];
});
afterAll(async () => {
  config.trustedIpRanges = trustedBefore;
  await db.destroy();
});

let seq = 0;
const address = () => ({ 'X-Forwarded-For': `10.57.${Math.floor(++seq / 200)}.${(seq % 200) + 1}` });
const emailOf = async (m: Member) => (await db('users').where({ id: m.id }).first('email')).email as string;
const login = (email: unknown, password: string) =>
  request(app).post('/api/auth/login').set(address()).send({ email, password });

describe('the password', () => {
  it('has one lock per account, also for other spellings of the address', async () => {
    const email = await emailOf(kari);
    const spelled = email.replace('kari', 'kåri');
    for (let i = 0; i < 5; i++) expect((await login(email, 'feil')).status).toBe(401);
    for (let i = 0; i < 5; i++) expect((await login(spelled, 'feil')).status).toBe(401);
    expect((await login(email, PASSWORD)).status).toBe(429);
    expect((await login(spelled, PASSWORD)).status).toBe(429);
  });

  it('counts guesses sent at the same time', async () => {
    const email = await emailOf(per);
    const all = await Promise.all(Array.from({ length: 16 }, () => login(email, 'feil')));
    expect(all.filter((r) => r.status === 401)).toHaveLength(10);
    expect(all.filter((r) => r.status === 429)).toHaveLength(6);
  });

  it('is not looked up for an address with invisible characters, or one that is no text', async () => {
    const email = await emailOf(ola);
    await login(email.replace('@', '\u200b@'), PASSWORD).expect(400);
    await login([email], PASSWORD).expect(400);
    await login(email, PASSWORD).expect(200);
  });
});

describe('the code by e-mail', () => {
  beforeAll(() => {
    // Only this network is home, so a login from 10.57.x is from outside
    config.trustedIpRanges = '192.168.99.0/24';
  });
  beforeEach(() => mail.mockClear());

  /** Signs in as far as the code, and reads it from the e-mail. */
  async function start(m: Member) {
    const res = await login(await emailOf(m), PASSWORD);
    const text = (mail.mock.lastCall as unknown as [{ text: string }] | undefined)?.[0].text ?? '';
    return {
      status: res.status,
      challengeToken: res.body.challengeToken as string,
      code: /(\d{3}) (\d{3})/.exec(text)?.slice(1).join('') ?? ''
    };
  }
  const verify = (challengeToken: string, code: string) =>
    request(app).post('/api/auth/2fa/email/verify').set(address()).send({ challengeToken, code });
  const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

  it('signs in, once, also after some wrong guesses and a code used up', async () => {
    const first = await start(eva);
    for (let i = 0; i < 5; i++) expect((await verify(first.challengeToken, wrong(first.code))).status).toBe(401);
    expect((await verify(first.challengeToken, first.code)).status).toBe(401);
    const next = await start(eva);
    expect((await verify(next.challengeToken, wrong(next.code))).status).toBe(401);
    const both = await Promise.all([verify(next.challengeToken, next.code), verify(next.challengeToken, next.code)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('gives five guesses per code, also when they come at the same time', async () => {
    const { challengeToken, code } = await start(liv);
    const all = await Promise.all(Array.from({ length: 9 }, () => verify(challengeToken, wrong(code))));
    expect(all.every((r) => r.status === 401)).toBe(true);
    // Five were compared; the sixth did not count, and the right code is gone
    expect((await verify(challengeToken, code)).status).toBe(401);
  });

  it('gives no more guesses with a new login, once the account has used ten', async () => {
    const { challengeToken, code } = await start(ola);
    for (let i = 0; i < 5; i++) await verify(challengeToken, wrong(code));
    const second = await start(ola);
    for (let i = 0; i < 5; i++) await verify(second.challengeToken, wrong(second.code));
    expect((await start(ola)).status).toBe(429);
  });
});

describe('a backup code', () => {
  it('signs in once, also when sent twice at the same time', async () => {
    const codes = ['reserve-en', 'reserve-to'];
    await db('users')
      .where({ id: eva.id })
      .update({
        totp_enabled: true,
        totp_secret: new OTPAuth.Secret().base32,
        totp_backup_codes: JSON.stringify(codes.map((c) => crypto.createHash('sha256').update(c).digest('hex')))
      });
    const use = async (code: string) => {
      const { challengeToken } = (await login(await emailOf(eva), PASSWORD).expect(200)).body;
      return request(app).post('/api/auth/2fa/verify').set(address()).send({ challengeToken, code });
    };
    const both = await Promise.all([use('reserve-en'), use('reserve-en')]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
    expect((await use('reserve-to')).status).toBe(200);
    expect((await use('reserve-to')).status).toBe(401);
  });
});

describe('the passkey options', () => {
  it('are the same whether the address has an account, with a passkey, or not', async () => {
    await db('passkeys').insert({
      user_id: ola.id,
      credential_id: `test-${crypto.randomUUID()}`,
      public_key: 'x',
      counter: 0,
      transports: '["internal"]'
    });
    const options = async (email?: string) => {
      const { challenge, ...rest } = (
        await request(app).post('/api/auth/passkey/login-options').set(address()).send({ email }).expect(200)
      ).body;
      expect(challenge).toBeTruthy();
      return rest;
    };
    expect(await options(await emailOf(ola))).toEqual(await options('ingen@test.local'));
    expect(await options()).toEqual(await options('ingen@test.local'));
  });
});
