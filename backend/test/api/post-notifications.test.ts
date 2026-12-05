// Current behaviour of family_post and family_comment notifications (v1, December 2026).
// Written before the posts service moves (plan phase 4): when it moves, these must stay green,
// or the change in behaviour must be deliberate and written down in docs/v2-plan.md §10.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createFamily, db, notificationsFor, settle, type Family, type Member } from './helpers.ts';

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
