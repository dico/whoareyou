// The refresh token is an httpOnly cookie (http/refresh-cookie.ts, docs/security.md «Session
// cookie»): every way in sets it and none puts it in the body, refresh reads it and swaps it,
// logout clears it, a request from another site or without the header is refused, and an
// ended session cannot be refreshed. A switched household survives a refresh.
import jwt from 'jsonwebtoken';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { app, createFamily, db, sessionToken, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';
const CSRF = { 'X-Requested-With': 'fetch' };

let liv: Member, siv: Member, tor: Member;
let otherTenantId: number;

beforeAll(async () => {
  const family = await createFamily(['Liv', 'Siv', 'Tor']);
  [liv, siv, tor] = family.members as [Member, Member, Member];
  otherTenantId = (await createFamily(['Ask'])).tenantId;
});

afterAll(async () => {
  await db.destroy();
});

// Login shares a limit of 20 requests per 15 minutes per address (app.js).
let addressSeq = 0;
function freshAddress() {
  addressSeq += 1;
  return { 'X-Forwarded-For': `10.88.${Math.floor(addressSeq / 200)}.${(addressSeq % 200) + 1}` };
}
const emailOf = async (m: Member) => (await db('users').where({ id: m.id }).first('email')).email as string;
const login = (email: string, password = PASSWORD) =>
  request(app).post('/api/auth/login').set(freshAddress()).send({ email, password });

/** The Set-Cookie line for way_refresh, if the answer has one. */
function cookieLine(res: request.Response): string | undefined {
  const lines = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
  return lines.find((line) => line.startsWith('way_refresh='));
}
/** `way_refresh=<value>`, to send back. */
function cookieOf(res: request.Response): string {
  const line = cookieLine(res);
  if (!line) throw new Error(`no way_refresh cookie: ${JSON.stringify(res.headers['set-cookie'])}`);
  return line.split(';')[0] ?? '';
}
const refresh = (cookie?: string) => {
  const r = request(app).post('/api/auth/refresh').set(CSRF);
  return cookie ? r.set('Cookie', cookie) : r;
};
const tenantOf = (token: string) => (jwt.decode(token) as { tenantId: number }).tenantId;

describe('signing in', () => {
  it('sets the refresh token as an httpOnly, SameSite=Strict cookie for /api/auth, and not in the body', async () => {
    const res = await login(await emailOf(liv)).expect(200);
    const line = cookieLine(res) ?? '';
    expect(line).toMatch(/^way_refresh=[A-Za-z0-9_-]{40,};/);
    expect(line).toMatch(/; HttpOnly/i);
    expect(line).toMatch(/; SameSite=Strict/i);
    expect(line).toMatch(/; Path=\/api\/auth(;|$)/);
    const maxAge = Number(/Max-Age=(\d+)/.exec(line)?.[1]);
    expect(maxAge).toBeGreaterThan(29 * 86_400);
    expect(maxAge).toBeLessThanOrEqual(30 * 86_400);
    expect(res.body.token).toBeTruthy();
    expect(res.body).not.toHaveProperty('refreshToken');
    expect(JSON.stringify(res.body)).not.toContain(cookieOf(res).slice('way_refresh='.length));
  });

  it('marks the cookie Secure when the page is on https, and not on plain http', async () => {
    const https = await login(await emailOf(liv))
      .set('Host', 'way.example')
      .set('Origin', 'https://way.example')
      .expect(200);
    expect(cookieLine(https)).toMatch(/; Secure/i);
    const http = await login(await emailOf(liv))
      .set('Host', '192.168.1.210')
      .set('Origin', 'http://192.168.1.210:8080')
      .expect(200);
    expect(cookieLine(http)).not.toMatch(/; Secure/i);
  });

  it('sets the cookie after the code from the app, too', async () => {
    const secret = new OTPAuth.Secret();
    await db('users').where({ id: tor.id }).update({ totp_enabled: true, totp_secret: secret.base32 });
    try {
      const step = await login(await emailOf(tor)).expect(200);
      expect(step.body.requires_2fa).toBe(true);
      expect(cookieLine(step)).toBeUndefined();
      const code = new OTPAuth.TOTP({ secret, digits: 6, period: 30 }).generate();
      const done = await request(app)
        .post('/api/auth/2fa/verify')
        .set(freshAddress())
        .send({ challengeToken: step.body.challengeToken, code })
        .expect(200);
      expect(done.body).not.toHaveProperty('refreshToken');
      await refresh(cookieOf(done)).expect(200);
    } finally {
      await db('users').where({ id: tor.id }).update({ totp_enabled: false, totp_secret: null });
    }
  });
});

describe('refresh', () => {
  it('gives a new access token for the cookie, swaps the cookie, and puts no refresh token in the body', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const res = await refresh(c0).expect(200);
    expect(Object.keys(res.body)).toEqual(['token']);
    const c1 = cookieOf(res);
    expect(c1).not.toBe(c0);
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
  });

  it('lets the token before a swap in until the new one is used, then never again', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const c1 = cookieOf(await refresh(c0).expect(200));
    // Another tab at the same moment, with the old cookie: a token, and no new cookie.
    const twin = await refresh(c0).expect(200);
    expect(cookieLine(twin)).toBeUndefined();
    // The new one is used: the old one is done with.
    const c2 = cookieOf(await refresh(c1).expect(200));
    await refresh(c0).expect(401);
    await refresh(c2).expect(200);
  });

  it('gives the old token a new cookie again when the last answer was lost', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const lost = cookieOf(await refresh(c0).expect(200));
    const sid = (jwt.decode((await refresh(c0)).body.token) as { sid: string }).sid;
    await db('sessions').where({ uuid: sid }).update({ refresh_rotated_at: new Date(Date.now() - 5 * 60_000) });
    const again = cookieOf(await refresh(c0).expect(200));
    expect(again).not.toBe(lost);
    await refresh(again).expect(200);
    await refresh(lost).expect(401);
  });

  it('is 401 without a cookie or with an unknown one, and clears a bad one', async () => {
    await refresh().expect(401);
    const unknown = await refresh('way_refresh=nothing-like-it').expect(401);
    // The bad cookie is cleared
    expect(cookieLine(unknown)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('does not read a refresh token in the body (where localStorage tokens were sent before)', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const raw = decodeURIComponent(c0.slice('way_refresh='.length));
    await request(app).post('/api/auth/refresh').set(CSRF).send({ refreshToken: raw }).expect(401);
    await refresh(c0).expect(200);
  });

  it('migration 119 ends every session there is', async () => {
    const { up } = await import('../../src/migrations/119_end_all_sessions.js');
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const rolledBack = new Error('roll back');
    await db
      .transaction(async (trx) => {
        await up(trx);
        expect(await trx('sessions').where({ is_active: true }).count('* as n').first()).toEqual({ n: 0 });
        throw rolledBack;
      })
      .catch((err: unknown) => {
        if (err !== rolledBack) throw err;
      });
    // Rolled back here, so the other tests keep their sessions.
    await refresh(c0).expect(200);
  });

  it('cannot renew a session that was ended elsewhere or by a new password', async () => {
    const email = await emailOf(siv);
    const here = cookieOf(await login(email).expect(200));
    const elsewhere = await sessionToken(await db('users').where({ id: siv.id }).first());
    await request(app).delete('/api/auth/sessions').set('Authorization', `Bearer ${elsewhere}`).expect(200);
    await refresh(here).expect(401);

    const again = cookieOf(await login(email).expect(200));
    await request(app)
      .post('/api/auth/change-password')
      .set(freshAddress())
      .set('Authorization', `Bearer ${elsewhere}`)
      .send({ current_password: PASSWORD, new_password: PASSWORD })
      .expect(200);
    await refresh(again).expect(401);
  });

  it('stays in the household the session switched to, while still a member there', async () => {
    await db('tenant_members').insert({ user_id: liv.id, tenant_id: otherTenantId, role: 'member' });
    try {
      const signedIn = await login(await emailOf(liv)).expect(200);
      const home = tenantOf(signedIn.body.token);
      const switched = await request(app)
        .post('/api/auth/switch-tenant')
        .set('Authorization', `Bearer ${signedIn.body.token}`)
        .send({ tenant_uuid: (await db('tenants').where({ id: otherTenantId }).first('uuid')).uuid })
        .expect(200);
      expect(tenantOf(switched.body.token)).toBe(otherTenantId);
      const after = await refresh(cookieOf(signedIn)).expect(200);
      expect(tenantOf(after.body.token)).toBe(otherTenantId);

      await db('tenant_members').where({ user_id: liv.id, tenant_id: otherTenantId }).del();
      const gone = await refresh(cookieOf(after)).expect(200);
      expect(tenantOf(gone.body.token)).toBe(home);
    } finally {
      await db('tenant_members').where({ user_id: liv.id, tenant_id: otherTenantId }).del();
    }
  });
});

describe('logout', () => {
  it('ends the session and clears the cookie', async () => {
    const signedIn = await login(await emailOf(liv)).expect(200);
    const cookie = cookieOf(signedIn);
    const res = await request(app).post('/api/auth/logout').set(CSRF).set('Cookie', cookie).expect(200);
    expect(cookieLine(res)).toMatch(/^way_refresh=;.*Expires=Thu, 01 Jan 1970/);
    expect(cookieLine(res)).toMatch(/; Path=\/api\/auth/);
    await refresh(cookie).expect(401);
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${signedIn.body.token}`).expect(401);
  });

  it('clears the cookie also when the session is already gone, or there is none', async () => {
    const res = await request(app).post('/api/auth/logout').set(CSRF).set('Cookie', 'way_refresh=gone').expect(200);
    expect(cookieLine(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
    await request(app).post('/api/auth/logout').set(CSRF).expect(200);
  });

  it('ends the session of the access token when the cookie is missing', async () => {
    const signedIn = await login(await emailOf(liv)).expect(200);
    await request(app).post('/api/auth/logout').set(CSRF).set('Authorization', `Bearer ${signedIn.body.token}`).expect(200);
    await refresh(cookieOf(signedIn)).expect(401);
  });
});

describe('requests from another site', () => {
  it('refresh and logout need the X-Requested-With header', async () => {
    const cookie = cookieOf(await login(await emailOf(liv)).expect(200));
    await request(app).post('/api/auth/refresh').set('Cookie', cookie).expect(403);
    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(403);
    // Still signed in
    await refresh(cookie).expect(200);
  });

  it('are refused when the Origin is another site', async () => {
    const before = config.cors.origin;
    config.cors.origin = 'https://way.example';
    try {
      const cookie = cookieOf(await login(await emailOf(liv)).set('Origin', 'https://way.example').expect(200));
      await refresh(cookie).set('Origin', 'https://evil.example').expect(403);
      await request(app).post('/api/auth/logout').set(CSRF).set('Cookie', cookie).set('Origin', 'https://evil.example').expect(403);
      await login(await emailOf(liv)).set('Origin', 'https://evil.example').expect(403);
      // The app's own origin, and the site the request was sent to (any port)
      await refresh(cookie).set('Origin', 'https://way.example').expect(200);
      const sameHost = await login(await emailOf(liv)).set('Host', '192.168.1.210').set('Origin', 'http://192.168.1.210:8080');
      expect(sameHost.status).toBe(200);
    } finally {
      config.cors.origin = before;
    }
  });
});
