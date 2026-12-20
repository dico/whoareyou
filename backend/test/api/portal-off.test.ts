// The family portal is off in code until the app has its pages again (config.portal,
// docs/portal.md, docs/todo.md, phase 8): no guest login, share link, portal route, file through
// the portal's fallback on /uploads, or digest e-mail. The data and /api/portal-admin stay.
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { sendPortalDigestsForTenant, sendPortalGuestDigest } from '../../src/services/portal-notification-email.js';
import { app, as, createFamily, db, type Family, type Member } from './helpers.ts';

let family: Family;
let admin: Member;
let guest: { id: number; token: string };
let photo: string;

beforeAll(async () => {
  family = await createFamily(['Mor']);
  [admin] = family.members as [Member];
  await db('tenants').where({ id: family.tenantId }).update({ portal_enabled: true });

  const child = (await as(admin).post('/api/contacts').send({ first_name: 'Ella' }).expect(201)).body.contact
    .uuid as string;
  const res = await as(admin)
    .post('/api/portal-admin/guests')
    .send({ display_name: 'Bestemor', contact_uuids: [child] })
    .expect(201);
  const row = await db('portal_guests').where({ uuid: res.body.uuid }).first();
  await db('portal_guests')
    .where({ id: row.id })
    .update({ email: `bestemor-${row.id}@test.local`, notifications_enabled: true });
  // A portal token belongs to a live session (middleware/portal-auth.js).
  const sid = `off-${row.id}`;
  await db('portal_sessions').insert({
    uuid: sid,
    portal_guest_id: row.id,
    refresh_token_hash: 'x'.repeat(64),
    is_active: true,
    expires_at: new Date(Date.now() + 3600_000)
  });
  guest = {
    id: row.id,
    token: jwt.sign({ portalGuestId: row.id, tenantId: family.tenantId, type: 'portal', sid }, config.jwt.secret, {
      expiresIn: '15m'
    })
  };

  // A shared post about the child: what a guest would see
  const post = (await as(admin).post('/api/posts').send({ body: 'Ella', about_contact_uuid: child }).expect(201)).body
    .post.uuid as string;
  photo = `/uploads/posts/${post}/media_0.webp`;
});

afterEach(() => {
  config.portal.enabled = false;
});

afterAll(async () => {
  await db.destroy();
});

const asGuest = (method: 'get' | 'post', url: string) =>
  request(app)[method](url).set('Authorization', `Bearer ${guest.token}`);

describe('the portal while it is off (the default)', () => {
  it('is off unless PORTAL_ENABLED=true', () => {
    expect(process.env.PORTAL_ENABLED).not.toBe('true');
    expect(config.portal.enabled).toBe(false);
  });

  it('answers 404 on login, share links, refresh and every guest route', async () => {
    await request(app).post('/api/portal/auth/login').send({ email: 'a@b.c', password: 'x' }).expect(404);
    await request(app).post('/api/portal/auth/link').send({ token: 'x'.repeat(64) }).expect(404);
    await request(app).post('/api/portal/auth/refresh').send({ refresh_token: 'x' }).expect(404);
    await asGuest('get', '/api/portal/me').expect(404);
    await asGuest('get', '/api/portal/contacts').expect(404);
  });

  it('lets no guest fetch files through /uploads', async () => {
    const res = await asGuest('get', photo);
    expect(res.status).toBe(401);
  });

  it('sends guests no digest e-mails', async () => {
    expect(await sendPortalGuestDigest(guest.id)).toBe(0);
    await sendPortalDigestsForTenant(family.tenantId);
    const row = await db('portal_guests').where({ id: guest.id }).first('last_notification_email_at');
    expect(row.last_notification_email_at).toBeNull();
  });

  it('keeps the data and the admin routes', async () => {
    const res = await as(admin).get('/api/portal-admin/guests').expect(200);
    expect(JSON.stringify(res.body)).toContain('Bestemor');
  });
});

describe('the portal when switched on', () => {
  it('lets the guest in again', async () => {
    config.portal.enabled = true;
    await asGuest('get', '/api/portal/me').expect(200);
    const login = await request(app).post('/api/portal/auth/login').send({ email: 'ukjent@test.local', password: 'x' });
    expect(login.status).toBe(401);
  });
});
