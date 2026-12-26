// Signing in, as v2's own sign-in screen (web/src/routes/login) reads it: every answer of
// the login routes matches the contracts in shared/contracts/src/auth.ts. The routes are
// v1's; these tests pin what they answer before anything moves.
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LoginStep, SignedIn, SignInOptions } from '../../../shared/contracts/src/index.ts';
import { app, createFamily, db, trustNetworks, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';

let ola: Member, kari: Member;
let tenantId: number;

beforeAll(async () => {
  trustNetworks();
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  tenantId = family.tenantId;
});

afterAll(async () => {
  await db.destroy();
});

// Login shares a limit of 20 requests per 15 minutes per address (app.js), so each
// request here comes from an address of its own (see household.test.ts).
let addressSeq = 0;
function freshAddress() {
  addressSeq += 1;
  return { 'X-Forwarded-For': `10.77.${Math.floor(addressSeq / 200)}.${(addressSeq % 200) + 1}` };
}
const emailOf = async (m: Member) => (await db('users').where({ id: m.id }).first('email')).email as string;
const login = (email: string, password: string) =>
  request(app).post('/api/auth/login').set(freshAddress()).send({ email, password });

describe('signing in', () => {
  it('with the right password gives a session in the contract’s shape', async () => {
    const res = await login(await emailOf(ola), PASSWORD).expect(200);
    const step = LoginStep.parse(res.body);
    expect('token' in step).toBe(true);
    const signedIn = SignedIn.parse(res.body);
    expect(signedIn.user).toMatchObject({ uuid: ola.uuid, role: 'admin' });
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signedIn.token}`)
      .expect(200);
  });

  it('says the same about a wrong password and an unknown e-mail', async () => {
    const wrong = await login(await emailOf(ola), 'feil-passord-1').expect(401);
    const unknown = await login('ingen@test.local', PASSWORD).expect(401);
    expect(wrong.body.error).toBe(unknown.body.error);
  });

  it('asks for the code from the app when two-factor is on, then signs in', async () => {
    const secret = new OTPAuth.Secret();
    await db('users').where({ id: kari.id }).update({ totp_enabled: true, totp_secret: secret.base32 });
    const home = trustNetworks('');
    try {
      const res = await login(await emailOf(kari), PASSWORD).expect(200);
      const step = LoginStep.parse(res.body);
      if (!('requires_2fa' in step)) throw new Error('expected the two-factor step');
      await request(app)
        .post('/api/auth/2fa/verify')
        .set(freshAddress())
        .send({ challengeToken: step.challengeToken, code: '000000x' })
        .expect(401);
      const code = new OTPAuth.TOTP({ secret, digits: 6, period: 30 }).generate();
      const done = await request(app)
        .post('/api/auth/2fa/verify')
        .set(freshAddress())
        .send({ challengeToken: step.challengeToken, code })
        .expect(200);
      expect(SignedIn.parse(done.body).user.uuid).toBe(kari.uuid);
    } finally {
      trustNetworks(home);
      await db('users').where({ id: kari.id }).update({ totp_enabled: false, totp_secret: null });
    }
  });

  it('outside the trusted network without two-factor or e-mail, asks to set it up', async () => {
    const home = trustNetworks('');
    try {
      // Also when no trusted network is set at all: then every address is outside
      for (const trusted_ip_ranges of ['192.168.50.0/24', null]) {
        await db('tenants').where({ id: tenantId }).update({ trusted_ip_ranges });
        const res = await login(await emailOf(kari), PASSWORD).expect(200);
        expect(LoginStep.parse(res.body)).toMatchObject({ requires_2fa_setup: true }); // no SMTP in the tests
        expect(res.headers['set-cookie']).toBeUndefined();
      }
    } finally {
      trustNetworks(home);
      await db('tenants').where({ id: tenantId }).update({ trusted_ip_ranges: null });
    }
  });

  it('tells the sign-in screen whether «forgot password» is on', async () => {
    const res = await request(app).get('/api/system/registration-status').expect(200);
    expect(SignInOptions.parse(res.body)).toMatchObject({ password_reset: expect.any(Boolean) });
  });
});
