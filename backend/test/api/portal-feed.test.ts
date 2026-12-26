// What the family portal's pages read and write (routes/portal.js) matches the contracts in
// shared/contracts/src/portal.ts, strictly: a field the API sends but the contract does not
// list fails here. Signed in as a guest with a password, as the pages do.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PortalComments,
  PortalContacts,
  PortalGallery,
  PortalMe,
  PortalMessage,
  PortalNotificationPrefs,
  PortalPost,
  PortalPostCreated,
  PortalReaction,
  PortalSignedIn,
  PortalTimeline
} from '../../../shared/contracts/src/index.ts';
import { config } from '../../src/config/index.js';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let admin: Member;
let ella: string;
let jonas: string;
let max: string;
let postUuid: string;
let token: string;
const password = 'bestemor-er-best';

const guest = {
  get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url: string) => request(app).post(url).set('Authorization', `Bearer ${token}`),
  put: (url: string) => request(app).put(url).set('Authorization', `Bearer ${token}`),
  delete: (url: string) => request(app).delete(url).set('Authorization', `Bearer ${token}`)
};

const strictTimeline = PortalTimeline.extend({ posts: PortalPost.strict().array() }).strict();

beforeAll(async () => {
  config.portal.enabled = true;
  const family = await createFamily(['Mor']);
  [admin] = family.members as [Member];
  await db('tenants').where({ id: family.tenantId }).update({ portal_enabled: true });
  const person = async (first_name: string) =>
    (await as(admin).post('/api/contacts').send({ first_name }).expect(201)).body.contact.uuid as string;
  ella = await person('Ella');
  jonas = await person('Jonas');
  max = await person('Max');
  const email = `farmor-${family.tenantId}@test.local`;
  await as(admin)
    .post('/api/portal-admin/guests')
    .send({ display_name: 'Farmor', email, password, contact_uuids: [ella, jonas] })
    .expect(201);
  postUuid = (
    await as(admin).post('/api/posts').send({ body: 'Første skoledag', about_contact_uuid: ella }).expect(201)
  ).body.post.uuid;
  await as(admin).post(`/api/posts/${postUuid}/comments`).send({ body: 'Så stor hun er blitt' }).expect(201);
  const signed = await request(app).post('/api/portal/auth/login').send({ email, password }).expect(200);
  token = PortalSignedIn.strict().parse(signed.body).token;
});

afterAll(async () => {
  config.portal.enabled = false;
  await db.destroy();
});

describe('the portal pages and the contracts', () => {
  it('who is signed in, their people and their e-mail choices', async () => {
    expect(PortalMe.strict().parse((await guest.get('/api/portal/me').expect(200)).body).guest.display_name).toBe(
      'Farmor'
    );
    const { contacts } = PortalContacts.strict().parse((await guest.get('/api/portal/contacts').expect(200)).body);
    expect(contacts.map((c) => c.uuid)).toEqual([ella, jonas]);
    const prefs = PortalNotificationPrefs.strict().parse(
      (await guest.get('/api/portal/notification-prefs').expect(200)).body
    );
    expect(prefs.has_email).toBe(true);
    const saved = await guest.put('/api/portal/notification-prefs').send({ new_post: false }).expect(200);
    PortalMessage.strict().parse(saved.body);
    await guest.put('/api/portal/notification-prefs').send({ new_post: 'ja' }).expect(400);
  });

  it('a person’s timeline, its comments and photos', async () => {
    const timeline = strictTimeline.parse((await guest.get(`/api/portal/contacts/${ella}/timeline`).expect(200)).body);
    const post = timeline.posts.find((p) => p.uuid === postUuid);
    expect(post).toMatchObject({ body: 'Første skoledag', comment_count: 1, reacted: false, is_own: false });
    expect(timeline.hasMore).toBe(false);
    const page = strictTimeline.parse(
      (await guest.get(`/api/portal/contacts/${ella}/timeline?limit=1&offset=0`).expect(200)).body
    );
    expect(page.posts).toHaveLength(1);
    expect(page.hasMore).toBe(true);

    const { comments } = PortalComments.strict().parse(
      (await guest.get(`/api/portal/posts/${postUuid}/comments`).expect(200)).body
    );
    expect(comments).toMatchObject([{ body: 'Så stor hun er blitt', is_own: false }]);
    PortalGallery.strict().parse((await guest.get(`/api/portal/contacts/${ella}/gallery`).expect(200)).body);
  });

  it('one feed of everyone the guest may see, newest first and each post once', async () => {
    const post = async (body: string, fields: Record<string, unknown>) =>
      (await as(admin).post('/api/posts').send({ body, ...fields }).expect(201)).body.post.uuid as string;
    const both = await post('Ella og Jonas', { about_contact_uuid: jonas, contact_uuids: [ella] });
    const hidden = await post('Bare Max', { about_contact_uuid: max });
    const secret = await post('Privat om Jonas', { about_contact_uuid: jonas, visibility: 'private' });

    const all = strictTimeline.parse((await guest.get('/api/portal/timeline').expect(200)).body);
    const uuids = all.posts.map((p) => p.uuid);
    expect(uuids.filter((u) => u === both)).toHaveLength(1);
    expect(uuids).toContain(postUuid);
    expect(uuids).not.toContain(hidden);
    expect(uuids).not.toContain(secret);
    const dates = all.posts.map((p) => new Date(p.post_date).getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));

    const first = strictTimeline.parse((await guest.get('/api/portal/timeline?limit=1').expect(200)).body);
    const second = strictTimeline.parse((await guest.get('/api/portal/timeline?limit=1&offset=1').expect(200)).body);
    expect([...first.posts, ...second.posts].map((p) => p.uuid)).toEqual(uuids.slice(0, 2));
  });

  it('never a sensitive post, nor one about or tagging a sensitive person', async () => {
    const post = async (body: string, fields: Record<string, unknown>) =>
      (await as(admin).post('/api/posts').send({ body, ...fields }).expect(201)).body.post.uuid as string;
    const about = await post('Om pappa, med Ella', { about_contact_uuid: max, contact_uuids: [ella] });
    const tagging = await post('Ella og pappa', { about_contact_uuid: ella, contact_uuids: [max] });
    const marked = await post('Sensitivt om Ella', { about_contact_uuid: ella, is_sensitive: true });
    await db('contacts').where({ uuid: max }).update({ is_sensitive: true });

    for (const url of ['/api/portal/timeline', `/api/portal/contacts/${ella}/timeline`]) {
      const uuids = strictTimeline.parse((await guest.get(url).expect(200)).body).posts.map((p) => p.uuid);
      expect(uuids).not.toContain(about);
      expect(uuids).not.toContain(tagging);
      expect(uuids).not.toContain(marked);
    }
    for (const uuid of [about, tagging, marked]) {
      await guest.get(`/api/portal/posts/${uuid}/comments`).expect(404);
      await guest.post(`/api/portal/posts/${uuid}/reactions`).expect(404);
      await guest.post(`/api/portal/posts/${uuid}/comments`).send({ body: 'x' }).expect(404);
    }
  });

  it('a heart, a comment of their own, and a post about Ella', async () => {
    const heart = PortalReaction.strict().parse(
      (await guest.post(`/api/portal/posts/${postUuid}/reactions`).expect(200)).body
    );
    expect(heart).toMatchObject({ reacted: true, reaction_count: 1, reaction_names: ['Farmor'] });

    await guest.post(`/api/portal/posts/${postUuid}/comments`).send({ body: 'Gratulerer!' }).expect(201);
    const { comments } = PortalComments.parse((await guest.get(`/api/portal/posts/${postUuid}/comments`)).body);
    const mine = comments.find((c) => c.is_own);
    expect(mine).toMatchObject({ body: 'Gratulerer!', author: 'Farmor' });
    await guest.delete(`/api/portal/posts/${postUuid}/comments/${mine!.id}`).expect(200);

    await guest.post('/api/portal/posts').send({ body: '', contact_uuid: ella }).expect(400);
    const created = PortalPostCreated.strict().parse(
      (await guest.post('/api/portal/posts').send({ body: 'Hilsen fra farmor', contact_uuid: ella }).expect(201)).body
    );
    const timeline = strictTimeline.parse((await guest.get(`/api/portal/contacts/${ella}/timeline`)).body);
    // A guest without a contact of their own is the writer by their display name
    expect(timeline.posts.find((p) => p.uuid === created.post.uuid)).toMatchObject({
      is_own: true,
      author: { name: 'Farmor', avatar: null }
    });
    await guest.put(`/api/portal/posts/${created.post.uuid}`).send({ body: 'Hilsen fra farmor!' }).expect(200);
    await guest.delete(`/api/portal/posts/${created.post.uuid}`).expect(200);
  });
});
