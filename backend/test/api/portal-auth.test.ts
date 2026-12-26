// The family portal's sign-in (routes/portal.js, middleware/portal-auth.js): the refresh token
// is an httpOnly cookie, never in the answer; refresh and logout need the cookie and the
// header; the media cookie opens files and nothing else (docs/security-public.md).
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { auditSettled } from '../../src/utils/audit.js';
import { app, as, createFamily, db, notificationsFor, type Family, type Member } from './helpers.ts';

let family: Family;
let admin: Member;
let email: string;
const password = 'bestemor-er-best';

beforeAll(async () => {
  config.portal.enabled = true;
  family = await createFamily(['Mor']);
  [admin] = family.members as [Member];
  await db('tenants').where({ id: family.tenantId }).update({ portal_enabled: true });
  const child = (await as(admin).post('/api/contacts').send({ first_name: 'Ella' }).expect(201)).body.contact
    .uuid as string;
  email = `bestemor-${family.tenantId}@test.local`;
  await as(admin)
    .post('/api/portal-admin/guests')
    .send({ display_name: 'Bestemor', email, password, contact_uuids: [child] })
    .expect(201);
});

afterAll(async () => {
  config.portal.enabled = false;
  await db.destroy();
});

/** The cookies a response set, by name. */
function cookies(res: request.Response): Map<string, string> {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return new Map((raw ?? []).map((c) => [c.slice(0, c.indexOf('=')), c]));
}

const login = () => request(app).post('/api/portal/auth/login').send({ email, password });

describe('portal sign-in', () => {
  it('puts the refresh token in an httpOnly cookie, never in the answer', async () => {
    const res = await login().expect(200);
    expect(res.body).toEqual({ token: expect.any(String), guest: { uuid: expect.any(String), display_name: 'Bestemor' } });
    const set = cookies(res);
    expect(set.get('way_portal')).toMatch(/HttpOnly/);
    expect(set.get('way_portal')).toMatch(/Path=\/api\/portal\/auth/);
    expect(set.get('way_portal')).toMatch(/SameSite=Strict/);
    expect(set.get('way_portal_media')).toMatch(/Path=\/uploads/);
  });

  it('refuses a wrong password and an unknown e-mail alike, and logs it', async () => {
    await request(app).post('/api/portal/auth/login').send({ email, password: 'feil' }).expect(401);
    await request(app).post('/api/portal/auth/login').send({ email: 'ingen@test.local', password }).expect(401);
    const failed = await db('audit_log').where({ action: 'portal.login_fail', tenant_id: family.tenantId }).count({ n: '*' });
    expect(Number(failed[0]?.n)).toBeGreaterThanOrEqual(1);
  });

  it('refreshes from the cookie with the header, and not without it', async () => {
    const cookie = cookies(await login()).get('way_portal')!.split(';')[0]!;
    await request(app).post('/api/portal/auth/refresh').set('Cookie', cookie).expect(403);
    const res = await request(app)
      .post('/api/portal/auth/refresh')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'fetch')
      .expect(200);
    await request(app).get('/api/portal/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
    await request(app).post('/api/portal/auth/refresh').set('X-Requested-With', 'fetch').expect(401);
  });

  it('the media token opens no route, and the app token no portal route', async () => {
    const media = cookies(await login()).get('way_portal_media')!.split(';')[0]!.split('=')[1]!;
    expect(jwt.decode(media)).toMatchObject({ purpose: 'portal-media' });
    await request(app).get('/api/portal/me').set('Authorization', `Bearer ${media}`).expect(401);
    await request(app).get('/api/portal/me').set('Authorization', `Bearer ${admin.token}`).expect(401);
  });

  it("the media cookie never opens a sensitive person's picture, not even the small one", async () => {
    const media = cookies(await login()).get('way_portal_media')!.split(';')[0]!;
    const person = async (first_name: string) =>
      (await as(admin).post('/api/contacts').send({ first_name }).expect(201)).body.contact.uuid as string;
    const open = await person('Onkel');
    const hidden = await person('Pappa');
    await db('contacts').where({ uuid: hidden }).update({ is_sensitive: true });
    const thumb = (uuid: string) => `/uploads/contacts/${uuid}/photo_1_thumb.webp`;
    // Allowed through (no such file, so 404), and refused for the sensitive one
    expect((await request(app).get(thumb(open)).set('Cookie', media)).status).not.toBe(403);
    await request(app).get(thumb(hidden)).set('Cookie', media).expect(403);
  });

  it('takes ten wrong passwords for a guest, from any address, and then none for a while', async () => {
    const guestEmail = `onkel-${family.tenantId}@test.local`;
    const child = (await as(admin).post('/api/contacts').send({ first_name: 'Ida' }).expect(201)).body.contact.uuid;
    await as(admin)
      .post('/api/portal-admin/guests')
      .send({ display_name: 'Onkel', email: guestEmail, password, contact_uuids: [child] })
      .expect(201);
    let n = 0;
    const attempt = (word: string) =>
      request(app)
        .post('/api/portal/auth/login')
        .set('X-Forwarded-For', `10.58.0.${++n}`)
        .send({ email: guestEmail, password: word });
    for (let i = 0; i < 9; i++) await attempt('feil').expect(401);
    await attempt(password).expect(200);
    for (let i = 0; i < 10; i++) await attempt('feil').expect(401);
    await attempt(password).expect(429);
    await auditSettled();
    // The household's admin is told, as for a member's account
    const alerts = await notificationsFor(admin, 'security');
    expect(alerts.map((a) => a.title)).toContain('failed_logins');
  });

  it('logging out ends the session: the cookie refreshes no more', async () => {
    const signed = await login();
    const cookie = cookies(signed).get('way_portal')!.split(';')[0]!;
    await request(app).post('/api/portal/auth/logout').set('Cookie', cookie).set('X-Requested-With', 'fetch').expect(204);
    await request(app).post('/api/portal/auth/refresh').set('Cookie', cookie).set('X-Requested-With', 'fetch').expect(401);
    await request(app).get('/api/portal/me').set('Authorization', `Bearer ${signed.body.token}`).expect(401);
  });
});
