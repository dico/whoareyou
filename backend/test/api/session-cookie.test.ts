// The refresh token is an httpOnly cookie (http/refresh-cookie.ts, docs/security-auth.md «Session
// cookie»): every way in sets it and none puts it in the body, refresh reads it and swaps it,
// logout clears it, a request from another site or without the header is refused, and an
// ended session cannot be refreshed. A switched household survives a refresh.
import fs from 'node:fs/promises';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { app, createFamily, db, sessionToken, trustNetworks, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';
const CSRF = { 'X-Requested-With': 'fetch' };

let liv: Member, siv: Member, tor: Member, ask: Member;
let otherTenantId: number;

beforeAll(async () => {
  trustNetworks();
  const family = await createFamily(['Liv', 'Siv', 'Tor']);
  [liv, siv, tor] = family.members as [Member, Member, Member];
  const other = await createFamily(['Ask']);
  otherTenantId = other.tenantId;
  [ask] = other.members as [Member];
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
/** The session of an answer with an access token. */
const sidOf = (res: request.Response) => (jwt.decode(res.body.token) as { sid: string }).sid;
/** As if the session's last swap was `minutes` ago. */
const backdate = (sid: string, minutes: number) => {
  const at = new Date(Date.now() - minutes * 60_000);
  return db('sessions').where({ uuid: sid }).update({ refresh_rotated_at: at, refresh_previous_at: at });
};
/** The details of the session.refresh_reuse entries for a session (the audit log is written after the answer). */
async function reuseAudits(sid: string) {
  for (let i = 0; i < 20; i++) {
    const rows = (await db('audit_log').where({ action: 'session.refresh_reuse' }).select('details')) as { details: unknown }[];
    const mine = rows
      .map((r) => (typeof r.details === 'string' ? JSON.parse(r.details) : r.details) as { session: string })
      .filter((d) => d.session === sid);
    if (mine.length) return mine;
    await new Promise((r) => setTimeout(r, 50));
  }
  return [];
}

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
    // From the trusted network; from outside it is 30 days (below)
    expect(maxAge).toBeLessThanOrEqual(365 * 86_400);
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
    const home = trustNetworks('');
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
      expect(Number(/Max-Age=(\d+)/.exec(cookieLine(done) ?? '')?.[1])).toBeLessThanOrEqual(30 * 86_400);
      await refresh(cookieOf(done)).expect(200);
    } finally {
      trustNetworks(home);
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

  it('gives another tab with the token before a swap an access token and no cookie, for a minute', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const c1 = cookieOf(await refresh(c0).expect(200));
    const twin = await refresh(c0).expect(200);
    expect(cookieLine(twin)).toBeUndefined();
    expect(twin.body.token).toBeTruthy();
    await refresh(c1).expect(200);
  });

  it('gives the token before a new cookie again when the last answer was lost, for ten minutes', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const lost = await refresh(c0).expect(200);
    await backdate(sidOf(lost), 9);
    const again = cookieOf(await refresh(c0).expect(200));
    expect(again).not.toBe(cookieOf(lost));
    await refresh(again).expect(200);
  });

  it('ends the session when the token before comes back after ten minutes', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const r1 = await refresh(c0).expect(200);
    await backdate(sidOf(r1), 11);
    await refresh(c0).expect(401);
    // Ended for the one with the newest cookie as well, and its access token stops at once.
    await refresh(cookieOf(r1)).expect(401);
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${r1.body.token}`).expect(401);
    expect(await reuseAudits(sidOf(r1))).toEqual([{ session: sidOf(r1), token: 'previous' }]);
  });

  it('does not start the ten minutes again when the token before gets a new cookie', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const r1 = await refresh(c0).expect(200);
    await backdate(sidOf(r1), 9);
    const again = cookieOf(await refresh(c0).expect(200));
    // Two minutes later: eleven since c0 was swapped out, though only two since the last swap.
    await db('sessions')
      .where({ uuid: sidOf(r1) })
      .update({
        refresh_rotated_at: new Date(Date.now() - 2 * 60_000),
        refresh_previous_at: new Date(Date.now() - 11 * 60_000)
      });
    await refresh(c0).expect(401);
    await refresh(again).expect(401);
  });

  it('ends the session when a token that was swapped out for good comes back', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const r1 = await refresh(c0).expect(200);
    // c1 is used: c0 is done with, even within the minute.
    const c2 = cookieOf(await refresh(cookieOf(r1)).expect(200));
    await refresh(c0).expect(401);
    await refresh(c2).expect(401);
    expect(await reuseAudits(sidOf(r1))).toEqual([{ session: sidOf(r1), token: 'retired' }]);
  });

  it('ends the session when the cookie that never arrived comes back after all', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const lost = await refresh(c0).expect(200);
    await backdate(sidOf(lost), 5);
    const again = cookieOf(await refresh(c0).expect(200));
    await refresh(cookieOf(lost)).expect(401);
    await refresh(again).expect(401);
  });

  it('notes where and with what the session is used now', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0').expect(200));
    const res = await refresh(c0)
      .set('X-Forwarded-For', '10.99.1.7')
      .set('User-Agent', 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0')
      .expect(200);
    const row = await db('sessions').where({ uuid: sidOf(res) }).first('ip_address', 'user_agent', 'device_label');
    expect(row.ip_address).toBe('10.99.1.7');
    expect(row.user_agent).toContain('Firefox/130.0');
    expect(row.device_label).toMatch(/^Firefox 130 on Linux/);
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

describe('the media cookie for /uploads', () => {
  /** `way_media=<value>` from an answer, to send back. */
  function mediaOf(res: request.Response): string {
    const lines = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    const line = lines.find((l) => l.startsWith('way_media='));
    if (!line) throw new Error(`no way_media cookie: ${JSON.stringify(res.headers['set-cookie'])}`);
    return line.split(';')[0] ?? '';
  }
  const mediaLine = (res: request.Response) =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []).find((l) => l.startsWith('way_media='));
  /** A picture in the folder of `member`'s person, on disk as an upload leaves it. */
  async function pictureOf(member: Member) {
    const rel = `contacts/${member.contactUuid}/photo_media_test.webp`;
    const abs = path.join(config.uploads.dir, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, 'webp');
    return `/uploads/${rel}`;
  }
  const fetchFile = (url: string, cookie?: string) => {
    const r = request(app).get(url);
    return cookie ? r.set('Cookie', cookie) : r;
  };

  it('comes with the sign-in: httpOnly, SameSite=Strict, for /uploads only, and opens the household’s files', async () => {
    const signedIn = await login(await emailOf(liv)).expect(200);
    const line = mediaLine(signedIn) ?? '';
    expect(line).toMatch(/; HttpOnly/i);
    expect(line).toMatch(/; SameSite=Strict/i);
    expect(line).toMatch(/; Path=\/uploads(;|$)/);
    expect(Number(/Max-Age=(\d+)/.exec(line)?.[1])).toBe(12 * 3600);
    const picture = await pictureOf(liv);
    await fetchFile(picture, mediaOf(signedIn)).expect(200);
    await fetchFile(picture).expect(401);
    // The access token in the address is not read any more
    await fetchFile(`${picture}?token=${encodeURIComponent(signedIn.body.token)}`).expect(401);
    // Another household's files stay closed
    await fetchFile(await pictureOf(ask), mediaOf(signedIn)).expect(403);
  });

  it('opens nothing but /uploads', async () => {
    const media = mediaOf(await login(await emailOf(liv)).expect(200));
    const token = decodeURIComponent(media.slice('way_media='.length));
    expect(jwt.decode(token)).toMatchObject({ purpose: 'media' });
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    await fetchFile(await pictureOf(liv)).set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('comes with every access token from a refresh, also when the refresh cookie stays', async () => {
    const c0 = cookieOf(await login(await emailOf(liv)).expect(200));
    const r1 = await refresh(c0).expect(200);
    await fetchFile(await pictureOf(liv), mediaOf(r1)).expect(200);
    const twin = await refresh(c0).expect(200);
    expect(cookieLine(twin)).toBeUndefined();
    await fetchFile(await pictureOf(liv), mediaOf(twin)).expect(200);
  });

  it('stops with the session, and logout clears it', async () => {
    const signedIn = await login(await emailOf(liv)).expect(200);
    const media = mediaOf(signedIn);
    const out = await request(app).post('/api/auth/logout').set(CSRF).set('Cookie', cookieOf(signedIn)).expect(200);
    expect(mediaLine(out)).toMatch(/^way_media=;.*Expires=Thu, 01 Jan 1970/);
    expect(mediaLine(out)).toMatch(/; Path=\/uploads/);
    await fetchFile(await pictureOf(liv), media).expect(401);
  });

  it('opens the files of the household the session is in', async () => {
    await db('tenant_members').insert({ user_id: liv.id, tenant_id: otherTenantId, role: 'member' });
    try {
      const signedIn = await login(await emailOf(liv)).expect(200);
      const media = mediaOf(signedIn);
      const theirs = await pictureOf(ask);
      await fetchFile(theirs, media).expect(403);
      await request(app)
        .post('/api/auth/switch-tenant')
        .set('Authorization', `Bearer ${signedIn.body.token}`)
        .send({ tenant_uuid: (await db('tenants').where({ id: otherTenantId }).first('uuid')).uuid })
        .expect(200);
      await fetchFile(theirs, media).expect(200);
      await fetchFile(await pictureOf(liv), media).expect(403);
    } finally {
      await db('tenant_members').where({ user_id: liv.id, tenant_id: otherTenantId }).del();
    }
  });
});

describe('limits', () => {
  /** Whether the answer came through the general API limit (1000 requests per 15 minutes). */
  const limited = (res: request.Response) =>
    Object.entries(res.headers).some(([name, value]) => /ratelimit/i.test(name) && String(value).includes('5000'));

  it('the routes under /api/auth that need no login are under the general API limit too', async () => {
    expect(limited(await refresh().expect(401))).toBe(true);
    expect(limited(await request(app).post('/api/auth/passkey/login-options').send({}).expect(200))).toBe(true);
    expect(limited(await request(app).get('/api/auth/me').expect(401))).toBe(true);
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
      // The listed origin is compared whole: the same host on http, or on another port, is not it.
      await refresh(cookie).set('Origin', 'http://way.example').expect(403);
      await refresh(cookie).set('Origin', 'https://way.example:8443').expect(403);
      // The app's own origin, and the site the request was sent to (any port when nginx's
      // Host has none; here, outside production, on the request's own scheme, http)
      await refresh(cookie).set('Origin', 'https://way.example').expect(200);
      const sameHost = await login(await emailOf(liv)).set('Host', '192.168.1.210').set('Origin', 'http://192.168.1.210:8080');
      expect(sameHost.status).toBe(200);
      await login(await emailOf(liv)).set('Host', '192.168.1.210').set('Origin', 'https://192.168.1.210').expect(403);
      await login(await emailOf(liv)).set('Host', '192.168.1.210:7600').set('Origin', 'http://192.168.1.210:8080').expect(403);
    } finally {
      config.cors.origin = before;
    }
  });

  it('in production, the site the request was sent to counts on https only, and cookies are always Secure', async () => {
    const [cors, env] = [config.cors.origin, config.env];
    config.cors.origin = 'https://way.example';
    config.env = 'production';
    try {
      // Another name for the same site (a second domain in the proxy), over https
      const other = await login(await emailOf(liv)).set('Host', 'way.example.net').set('Origin', 'https://way.example.net').expect(200);
      expect(cookieLine(other)).toMatch(/; Secure/i);
      // The same names over plain http are refused (a page on http, e.g. injected on the way)
      await login(await emailOf(liv)).set('Host', 'way.example.net').set('Origin', 'http://way.example.net').expect(403);
      await refresh(cookieOf(other)).set('Host', 'way.example').set('Origin', 'http://way.example').expect(403);
      // Secure even when no Origin says https
      const noOrigin = await login(await emailOf(liv)).expect(200);
      expect(cookieLine(noOrigin)).toMatch(/; Secure/i);
    } finally {
      config.cors.origin = cors;
      config.env = env;
    }
  });
});
