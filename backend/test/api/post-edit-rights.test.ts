// Who may change a post (domain/posts/access.ts, docs/security-access.md «Changing a post»): the one
// who wrote it may do everything; anyone else needs «Slette innlegg» for all posts (admins
// always have it) to change the text, people, where it is and its photos, and must be an
// admin to change who sees it. The timeline says so per post (can_edit,
// can_change_visibility).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let family: Family;
let admin: Member;
let member: Member;
let limited: Member;

async function newPost(by: Member, extra: Record<string, unknown> = {}) {
  const res = await as(by).post('/api/posts').send({ body: 'Original', ...extra }).expect(201);
  const uuid = res.body.post.uuid as string;
  const post = (await db('posts').where({ uuid }).first('id', 'tenant_id')) as { id: number; tenant_id: number };
  const [mediaId] = await db('post_media').insert({
    post_id: post.id,
    tenant_id: post.tenant_id,
    file_path: `/uploads/posts/${uuid}/missing.webp`,
    thumbnail_path: null,
    file_type: 'image/webp',
    file_size: 10,
    sort_order: 1
  });
  return { uuid, id: post.id, mediaId: mediaId as number };
}

const stored = (id: number) =>
  db('posts').where({ id }).first('body', 'visibility', 'circle_id', 'contact_id') as Promise<{
    body: string;
    visibility: string;
    circle_id: number | null;
    contact_id: number | null;
  }>;

async function flags(by: Member, uuid: string) {
  const res = await as(by).get(`/api/posts/${uuid}/view`).expect(200);
  return { can_edit: res.body.post.can_edit as boolean, can_change_visibility: res.body.post.can_change_visibility as boolean };
}

beforeAll(async () => {
  family = await createFamily(['Mor', 'Far', 'Ella']);
  [admin, member, limited] = family.members as [Member, Member, Member];
  await as(admin)
    .put(`/api/auth/members/${limited.uuid}`)
    .set({ 'X-Forwarded-For': '10.97.0.1' })
    .send({ role: 'limited' })
    .expect(200);
});

afterAll(async () => {
  await db.destroy();
});

describe('someone else’s post', () => {
  it('cannot be changed, hidden, widened or stripped of photos by a limited member', async () => {
    const post = await newPost(member);
    await as(limited).put(`/api/posts/${post.uuid}`).send({ body: 'Endret' }).expect(403);
    await as(limited).put(`/api/posts/${post.uuid}`).send({ visibility: 'private' }).expect(403);
    await as(limited).put(`/api/posts/${post.uuid}`).send({ about_contact_uuid: limited.contactUuid }).expect(403);
    await as(limited).delete(`/api/posts/${post.uuid}/media/${post.mediaId}`).expect(403);
    await as(limited).post(`/api/posts/${post.uuid}/media/${post.mediaId}/rotate`).expect(403);
    expect(await stored(post.id)).toMatchObject({ body: 'Original', visibility: 'shared', contact_id: null });
    expect(await db('post_media').where({ id: post.mediaId }).first('id')).toBeTruthy();
    expect(await flags(limited, post.uuid)).toEqual({ can_edit: false, can_change_visibility: false });
  });

  it('cannot have its audience changed by a member, who may still change the rest', async () => {
    const circle = await as(admin)
      .post('/api/circles')
      .send({ name: 'Kretsen', user_uuids: [admin.uuid, member.uuid] })
      .expect(201);
    const circleUuid = circle.body.circle.uuid as string;
    const post = await newPost(admin, { visibility: 'circle', circle_uuid: circleUuid });

    // Widening a circle post to everyone
    await as(member).put(`/api/posts/${post.uuid}`).send({ visibility: 'shared' }).expect(403);
    expect((await stored(post.id)).visibility).toBe('circle');

    // The whole form sent again, audience unchanged (v1), is a change of the text only
    await as(member)
      .put(`/api/posts/${post.uuid}`)
      .send({ body: 'Rettet', visibility: 'circle', circle_uuid: circleUuid })
      .expect(200);
    expect(await stored(post.id)).toMatchObject({ body: 'Rettet', visibility: 'circle' });
    expect(await flags(member, post.uuid)).toEqual({ can_edit: true, can_change_visibility: false });
  });

  it('can be changed in full by an admin', async () => {
    const post = await newPost(member);
    expect(await flags(admin, post.uuid)).toEqual({ can_edit: true, can_change_visibility: true });
    await as(admin).put(`/api/posts/${post.uuid}`).send({ body: 'Admin', visibility: 'family' }).expect(200);
    expect(await stored(post.id)).toMatchObject({ body: 'Admin', visibility: 'family' });
    await as(admin).delete(`/api/posts/${post.uuid}/media/${post.mediaId}`).expect(200);
    expect(await db('post_media').where({ id: post.mediaId }).first('id')).toBeUndefined();
  });
});

describe('one’s own post', () => {
  it('can be changed in full by a limited member who wrote it', async () => {
    const post = await newPost(limited);
    expect(await flags(limited, post.uuid)).toEqual({ can_edit: true, can_change_visibility: true });
    await as(limited).put(`/api/posts/${post.uuid}`).send({ body: 'Mitt', visibility: 'private' }).expect(200);
    expect(await stored(post.id)).toMatchObject({ body: 'Mitt', visibility: 'private' });
    await as(limited).delete(`/api/posts/${post.uuid}/media/${post.mediaId}`).expect(200);
  });
});
