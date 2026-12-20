// family_post and family_comment notifications. The first part was written before the posts
// service moved (plan phase 4) and stays green; the last part is the rule for each source
// (events/subscribers/notifications.ts): app, API token, portal, import and system.
// A change in behaviour must be deliberate and written down in docs/features.md (Notifications).
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { createPost, importComment } from '../../src/domain/posts/service.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { asSource, type Ctx } from '../../src/platform/ctx.ts';
import { app, as, createFamily, db, notificationsFor, settle, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member, kari: Member, per: Member;

beforeAll(async () => {
  fam = await createFamily(['Ola', 'Kari', 'Per']);
  [ola, kari, per] = fam.members as [Member, Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

async function clearNotifications() {
  await db('notifications').where({ tenant_id: fam.tenantId }).del();
}

async function post(author: Member, body: Record<string, unknown>) {
  const res = await as(author).post('/api/posts').send(body);
  expect(res.status).toBe(201);
  await settle();
  return res.body.post as { uuid: string; visibility: string };
}

describe('family_post', () => {
  it('goes to every other member who can see the post, not to the author', async () => {
    await clearNotifications();
    const p = await post(ola, { body: 'Første snøen i dag' });

    expect(p.visibility).toBe('shared');
    expect(await notificationsFor(ola)).toEqual([]);
    for (const m of [kari, per]) {
      expect(await notificationsFor(m)).toEqual([
        {
          type: 'family_post',
          title: 'Ola Test',
          body: `${p.uuid}||Første snøen i dag`,
          link: `/?post=${p.uuid}`
        }
      ]);
    }
  });

  it('links to the contact when the post is about someone', async () => {
    await clearNotifications();
    const c = await as(ola).post('/api/contacts').send({ first_name: 'Jonas', last_name: 'Test' });
    expect(c.status).toBe(201);
    const p = await post(ola, { body: 'Jonas falt på skøyter', about_contact_uuid: c.body.contact.uuid });

    const [n] = await notificationsFor(kari);
    expect(n?.link).toBe(`/contacts/${c.body.contact.uuid}?post=${p.uuid}`);
  });

  it('treats "family" visibility like shared for members', async () => {
    await clearNotifications();
    await post(ola, { body: 'Bare for familien', visibility: 'family' });
    expect(await notificationsFor(kari, 'family_post')).toHaveLength(1);
    expect(await notificationsFor(per, 'family_post')).toHaveLength(1);
  });

  it('notifies nobody for a private post', async () => {
    await clearNotifications();
    await post(ola, { body: 'Notat til meg selv', visibility: 'private' });
    for (const m of [ola, kari, per]) expect(await notificationsFor(m)).toEqual([]);
  });

  it('goes from those who can no longer see the post when it is made private', async () => {
    await clearNotifications();
    const p = await post(ola, { body: 'Først for alle' });
    await as(kari).post(`/api/posts/${p.uuid}/comments`).send({ body: 'Fint!' }).expect(201);
    await settle();
    expect(await notificationsFor(per)).toHaveLength(2);

    const told: number[] = [];
    const stop = on('notification.changed', (e) => {
      told.push(e.data.userId);
    });
    await as(ola).put(`/api/posts/${p.uuid}`).send({ visibility: 'private' }).expect(200);
    await settle();
    stop();

    expect(await notificationsFor(kari)).toEqual([]);
    expect(await notificationsFor(per)).toEqual([]);
    // Ola still sees his own post, so the comment on it stays
    expect((await notificationsFor(ola)).map((n) => n.type)).toEqual(['family_comment']);
    expect(told.sort((a, b) => a - b)).toEqual([kari.id, per.id].sort((a, b) => a - b));
  });

  it('cuts the preview to 120 characters on one line', async () => {
    await clearNotifications();
    const long = 'a'.repeat(100) + '\n\n' + 'b'.repeat(100);
    const p = await post(ola, { body: long });
    const [n] = await notificationsFor(kari);
    expect(n?.body).toBe(`${p.uuid}||${'a'.repeat(100)} ${'b'.repeat(19)}`);
  });

  describe('preferences', () => {
    it('scope "none" turns family_post off', async () => {
      await as(per).put('/api/notifications/prefs/family_post').send({ scope: 'none' }).expect(200);
      await clearNotifications();
      await post(ola, { body: 'Hei' });
      expect(await notificationsFor(per)).toEqual([]);
      expect(await notificationsFor(kari)).toHaveLength(1);
      await as(per).put('/api/notifications/prefs/family_post').send({ scope: 'both' }).expect(200);
    });

    it('scope "guests" skips posts from members, scope "family" keeps them', async () => {
      await as(per).put('/api/notifications/prefs/family_post').send({ scope: 'guests' }).expect(200);
      await as(kari).put('/api/notifications/prefs/family_post').send({ scope: 'family' }).expect(200);
      await clearNotifications();
      await post(ola, { body: 'Hei igjen' });
      expect(await notificationsFor(per)).toEqual([]);
      expect(await notificationsFor(kari)).toHaveLength(1);
      await as(per).put('/api/notifications/prefs/family_post').send({ scope: 'both' }).expect(200);
      await as(kari).put('/api/notifications/prefs/family_post').send({ scope: 'both' }).expect(200);
    });

    it('an override "never" on the author mutes that author only', async () => {
      await as(kari)
        .post('/api/notifications/overrides')
        .send({ contact_uuid: ola.contactUuid, type: 'family_post', mode: 'never' })
        .expect(201);
      await clearNotifications();
      await post(ola, { body: 'Fra Ola' });
      await post(per, { body: 'Fra Per' });
      expect((await notificationsFor(kari)).map((n) => n.title)).toEqual(['Per Test']);
      await db('user_notification_overrides').where({ user_id: kari.id }).del();
    });
  });
});

describe('family_comment', () => {
  it('goes to everyone who can see the post except the commenter', async () => {
    const p = await post(ola, { body: 'Hva skal vi ha til middag?' });
    await clearNotifications();
    const res = await as(kari).post(`/api/posts/${p.uuid}/comments`).send({ body: 'Taco!' });
    expect(res.status).toBe(201);
    await settle();

    expect(await notificationsFor(kari)).toEqual([]);
    for (const m of [ola, per]) {
      expect(await notificationsFor(m)).toEqual([
        { type: 'family_comment', title: 'Kari', body: `${p.uuid}|Taco!`, link: `/?post=${p.uuid}` }
      ]);
    }
  });

  it('scope "my_posts" only notifies about comments on your own posts', async () => {
    await as(per).put('/api/notifications/prefs/family_comment').send({ scope: 'my_posts' }).expect(200);
    const olasPost = await post(ola, { body: 'Olas innlegg' });
    const persPost = await post(per, { body: 'Pers innlegg' });
    await clearNotifications();
    await as(kari).post(`/api/posts/${olasPost.uuid}/comments`).send({ body: 'Til Ola' }).expect(201);
    await as(kari).post(`/api/posts/${persPost.uuid}/comments`).send({ body: 'Til Per' }).expect(201);
    await settle();

    expect((await notificationsFor(per)).map((n) => n.body)).toEqual([`${persPost.uuid}|Til Per`]);
    expect(await notificationsFor(ola)).toHaveLength(2);
    await as(per).put('/api/notifications/prefs/family_comment').send({ scope: 'all_posts' }).expect(200);
  });
});

// ── One rule per source ────────────────────────────────────────────────────

/** A ctx for a member, as the routes build it. */
function memberCtx(m: Member, extra: Partial<Ctx> = {}): Ctx {
  return {
    tenantId: fam.tenantId,
    actor: 'user',
    userId: m.id,
    guestId: null,
    source: 'ui',
    showSensitive: false,
    ...extra
  };
}

/** A portal guest who was given `contactUuid`, and requests with a portal token for them. */
async function portalGuest(name: string, contactUuid: string) {
  // The portal is off in code until it has pages again (config.portal); this test turns it on
  config.portal.enabled = true;
  await db('tenants').where({ id: fam.tenantId }).update({ portal_enabled: true });
  const res = await as(ola)
    .post('/api/portal-admin/guests')
    .send({ display_name: name, contact_uuids: [contactUuid] });
  expect(res.status).toBe(201);
  const guest = await db('portal_guests').where({ uuid: res.body.uuid }).first();
  // A portal token belongs to a live session (middleware/portal-auth.js).
  const sid = `test-${guest.id}`;
  await db('portal_sessions').insert({
    uuid: sid,
    portal_guest_id: guest.id,
    refresh_token_hash: 'x'.repeat(64),
    is_active: true,
    expires_at: new Date(Date.now() + 3600_000)
  });
  const token = jwt.sign(
    { portalGuestId: guest.id, tenantId: fam.tenantId, type: 'portal', sid },
    config.jwt.secret,
    { expiresIn: '15m' }
  );
  return {
    post: (url: string) => request(app).post(url).set('Authorization', `Bearer ${token}`)
  };
}

describe('the rule for each source', () => {
  const heard: AppEvent[] = [];
  let stop: () => void;
  let jonas: string;

  beforeAll(async () => {
    stop = on('*', (e) => {
      heard.push(e);
    });
    const res = await as(ola).post('/api/contacts').send({ first_name: 'Jonas', last_name: 'Kilde' });
    expect(res.status).toBe(201);
    jonas = res.body.contact.uuid as string;
  });
  afterAll(() => stop());

  const created = () => heard.filter((e) => e.type === 'post.created').map((e) => e.source);

  it('ui: everyone else who can see the post, as a member (more above)', async () => {
    await clearNotifications();
    heard.length = 0;
    await post(ola, { body: 'Fra appen' });
    expect(created()).toEqual(['ui']);
    expect(await notificationsFor(kari, 'family_post')).toHaveLength(1);
    expect(await notificationsFor(per, 'family_post')).toHaveLength(1);
    expect(await notificationsFor(ola)).toEqual([]);
  });

  it('api-token: the same as the app', async () => {
    await clearNotifications();
    heard.length = 0;
    const p = await createPost(memberCtx(ola, { actor: 'apiToken', source: 'api-token' }), {
      body: 'Fra en AI-nøkkel'
    });
    await settle();
    expect(created()).toEqual(['api-token']);
    for (const m of [kari, per]) {
      expect(await notificationsFor(m)).toEqual([
        {
          type: 'family_post',
          title: 'Ola Test',
          body: `${p.uuid}||Fra en AI-nøkkel`,
          link: `/?post=${p.uuid}`
        }
      ]);
    }
    expect(await notificationsFor(ola)).toEqual([]);
  });

  it('portal: the whole family, as a guest (settings can leave guests out)', async () => {
    const guest = await portalGuest('Bestemor Guri', jonas);
    await as(per).put('/api/notifications/prefs/family_post').send({ scope: 'family' }).expect(200);
    await clearNotifications();
    heard.length = 0;
    const res = await guest.post('/api/portal/posts').send({ body: 'Hilsen fra portalen', contact_uuid: jonas });
    expect(res.status).toBe(201);
    await settle();

    expect(created()).toEqual(['portal']);
    const uuid = res.body.post.uuid as string;
    const expected = {
      type: 'family_post',
      title: 'Bestemor Guri',
      body: `${uuid}||Hilsen fra portalen`,
      link: `/contacts/${jonas}?post=${uuid}`
    };
    expect(await notificationsFor(ola)).toEqual([expected]);
    expect(await notificationsFor(kari)).toEqual([expected]);
    expect(await notificationsFor(per)).toEqual([]); // Per wants posts from the family only
    await as(per).put('/api/notifications/prefs/family_post').send({ scope: 'both' }).expect(200);

    // A guest's comment goes to the family too
    const p = await post(ola, { body: 'Jonas på ski', about_contact_uuid: jonas });
    await clearNotifications();
    const comment = await guest.post(`/api/portal/posts/${p.uuid}/comments`).send({ body: 'Så flink!' });
    expect(comment.status).toBe(201);
    await settle();
    expect((await notificationsFor(ola)).map((n) => [n.type, n.title, n.body])).toEqual([
      ['family_comment', 'Bestemor Guri', `${p.uuid}|Så flink!`]
    ]);
  });

  it('import: nobody, but open screens still hear about it', async () => {
    await clearNotifications();
    heard.length = 0;
    const res = await as(ola).post('/api/import/momentgarden/manual').send({
      contact_uuid: jonas,
      author_contact_uuid: kari.contactUuid,
      body: 'Fra MomentGarden',
      post_date: '2019-05-03'
    });
    expect(res.status).toBe(201);
    await settle();

    expect(created()).toEqual(['import']);
    for (const m of [ola, kari, per]) expect(await notificationsFor(m)).toEqual([]);
    const row = await db('posts').where({ uuid: res.body.uuid }).first();
    const kariContact = await db('contacts').where({ uuid: kari.contactUuid }).first();
    expect(row.author_contact_id).toBe(kariContact.id);

    // Imported comments are quiet as well
    await importComment(asSource(memberCtx(ola), 'import'), row.id, {
      body: 'Gammel kommentar',
      contactId: null,
      nickname: 'Mormor',
      createdAt: null
    });
    await settle();
    for (const m of [ola, kari, per]) expect(await notificationsFor(m)).toEqual([]);
  });

  it('system: nobody', async () => {
    await clearNotifications();
    heard.length = 0;
    await createPost(asSource(memberCtx(ola), 'system'), { body: 'Fra en jobb' });
    await settle();
    expect(created()).toEqual(['system']);
    for (const m of [ola, kari, per]) expect(await notificationsFor(m)).toEqual([]);
  });
});
