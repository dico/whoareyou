// Routes only v1 used, with the checks their v2 equivalents have (security review after the
// switch, 8 Dec 2026; docs/v2-plan.md §10): the MomentGarden import is for the admin and only
// touches what the admin may see, its cleanup is gone, v1's family-tree routes are gone, and
// birth years, mg-imported and photo books follow visibility and sensitive mode.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importComment, importReaction } from '../../src/domain/posts/service.ts';
import type { Ctx } from '../../src/platform/ctx.ts';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let family: Family;
let admin: Member;
let member: Member;

beforeAll(async () => {
  family = await createFamily(['Mor', 'Far']);
  [admin, member] = family.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

async function person(by: Member, body: Record<string, unknown>): Promise<string> {
  const res = await as(by).post('/api/contacts').send(body);
  expect(res.status).toBe(201);
  return res.body.contact.uuid as string;
}

async function post(by: Member, body: Record<string, unknown>): Promise<{ id: number; uuid: string }> {
  const res = await as(by).post('/api/posts').send(body);
  expect(res.status).toBe(201);
  return db('posts').where({ uuid: res.body.post.uuid }).first('id', 'uuid');
}

/** Marks a post as imported from MomentGarden, as the ZIP import does. */
async function markImported(postId: number, momentId: number) {
  await db('post_media').insert({
    post_id: postId,
    tenant_id: family.tenantId,
    file_path: '',
    file_type: 'text/plain',
    file_size: 0,
    external_id: `mg:${momentId}`,
    sort_order: 0
  });
}

const importCtx = (m: Member): Ctx => ({
  tenantId: family.tenantId,
  actor: 'user',
  userId: m.id,
  guestId: null,
  source: 'import',
  showSensitive: false
});

describe('MomentGarden import', () => {
  it('is for the admin only, every route (403 for a member)', async () => {
    const someone = await person(admin, { first_name: 'Barn' });
    await as(member).post('/api/import/momentgarden').expect(403);
    await as(member).get(`/api/import/momentgarden/sync-ids?contact_uuid=${someone}`).expect(403);
    await as(member).post('/api/import/momentgarden/discover-users').send({ cookie: 'x', contact_uuid: someone }).expect(403);
    await as(member).post('/api/import/momentgarden/sync-one').send({ cookie: 'x', moment_id: '1', post_id: 1 }).expect(403);
    await as(member)
      .post('/api/import/momentgarden/manual')
      .send({ contact_uuid: someone, author_contact_uuid: member.contactUuid })
      .expect(403);
    await as(member).post('/api/import/momentgarden/cleanup').expect(403);
  });

  it('has no cleanup any more, and members’ hearts stay', async () => {
    const p = await post(admin, { body: 'Et innlegg' });
    await as(member).post(`/api/posts/${p.uuid}/reactions`).send({}).expect((r) => expect(r.status).toBeLessThan(300));
    const before = await db('post_reactions').where({ post_id: p.id }).count({ n: '*' }).first();
    expect(Number(before?.n)).toBeGreaterThan(0);

    await as(admin).post('/api/import/momentgarden/cleanup').expect(404);
    const after = await db('post_reactions').where({ post_id: p.id }).count({ n: '*' }).first();
    expect(Number(after?.n)).toBe(Number(before?.n));
  });

  it('sync-one refuses a post the admin cannot see, before it fetches anything', async () => {
    const secret = await post(member, { body: 'Bare mitt', visibility: 'private' });
    const res = await as(admin)
      .post('/api/import/momentgarden/sync-one')
      .send({ cookie: 'x', moment_id: '123', post_id: secret.id });
    expect(res.status).toBe(404);
    expect(await db('post_reactions').where({ post_id: secret.id })).toHaveLength(0);
    expect(await db('post_comments').where({ post_id: secret.id })).toHaveLength(0);

    await as(admin)
      .post('/api/import/momentgarden/sync-one')
      .send({ cookie: 'x', moment_id: '1&x=2', post_id: secret.id })
      .expect(400);
  });

  it('adds hearts and comments only to posts the importer may see', async () => {
    const secret = await post(member, { body: 'Hemmelig', visibility: 'private' });
    const ctx = importCtx(admin);
    await expect(importReaction(ctx, secret.id, null)).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      importComment(ctx, secret.id, { body: 'Hei', contactId: null, nickname: 'Mormor', createdAt: null })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(await db('post_reactions').where({ post_id: secret.id })).toHaveLength(0);
    expect(await db('post_comments').where({ post_id: secret.id })).toHaveLength(0);

    // One the admin sees is fine
    const open = await post(member, { body: 'For alle' });
    await importReaction(ctx, open.id, null);
    expect(await importComment(ctx, open.id, { body: 'Hei', contactId: null, nickname: 'Mormor', createdAt: null })).toBe(
      true
    );
    expect(await db('post_reactions').where({ post_id: open.id })).toHaveLength(1);
    expect((await db('post_comments').where({ post_id: open.id }).first('body')).body).toBe('[Mormor] Hei');
  });

  it('sync-ids and manual do not reach people the admin cannot see', async () => {
    const hidden = await person(member, { first_name: 'Skjult', visibility: 'private' });
    await as(admin).get(`/api/import/momentgarden/sync-ids?contact_uuid=${hidden}`).expect(404);
    await as(admin)
      .post('/api/import/momentgarden/manual')
      .send({ contact_uuid: hidden, author_contact_uuid: admin.contactUuid })
      .expect(404);
  });

  it('sync-ids lists only moments on posts the admin may see', async () => {
    const child = await person(admin, { first_name: 'Ella' });
    const open = await post(admin, { body: 'Ella går', about_contact_uuid: child });
    const secret = await post(member, { body: 'Ella hemmelig', about_contact_uuid: child, visibility: 'private' });
    await markImported(open.id, 501);
    await markImported(secret.id, 502);
    const res = await as(admin).get(`/api/import/momentgarden/sync-ids?contact_uuid=${child}`).expect(200);
    expect(res.body.moments.map((m: { moment_id: string }) => m.moment_id)).toEqual(['501']);
  });
});

describe('GET /api/posts/mg-imported', () => {
  it('lists only imported posts the admin may see, and no sensitive ones', async () => {
    const mine = await post(admin, { body: 'Importert, delt' });
    const theirs = await post(member, { body: 'Importert, privat', visibility: 'private' });
    const touchy = await post(admin, { body: 'Importert, sensitiv' });
    await db('posts').where({ id: touchy.id }).update({ is_sensitive: true });
    for (const [i, p] of [mine, theirs, touchy].entries()) await markImported(p.id, 600 + i);

    const res = await as(admin).get('/api/posts/mg-imported').expect(200);
    const uuids = res.body.posts.map((p: { uuid: string }) => p.uuid);
    expect(uuids).toContain(mine.uuid);
    expect(uuids).not.toContain(theirs.uuid);
    expect(uuids).not.toContain(touchy.uuid);
  });
});

describe('v1 family-tree routes', () => {
  it('are gone (v2 uses /graph)', async () => {
    await as(admin).get(`/api/relationships/family-tree/${admin.contactUuid}`).expect(404);
    await as(admin).get(`/api/relationships/tree/${admin.contactUuid}`).expect(404);
    await as(admin).get('/api/relationships/graph').expect(200);
  });
});

describe('GET /api/contacts/birth-years/list', () => {
  it('has only the years of people the caller may see', async () => {
    await person(member, { first_name: 'Privat', visibility: 'private', birth_year: 1901 });
    const touchy = await person(admin, { first_name: 'Sensitiv', birth_year: 1902 });
    await db('contacts').where({ uuid: touchy }).update({ is_sensitive: true });
    await person(admin, { first_name: 'Delt', birth_year: 1903 });

    const forAdmin = (await as(admin).get('/api/contacts/birth-years/list').expect(200)).body.years;
    expect(forAdmin).toContain(1903);
    expect(forAdmin).not.toContain(1901);
    expect(forAdmin).not.toContain(1902);
    const forMember = (await as(member).get('/api/contacts/birth-years/list').expect(200)).body.years;
    expect(forMember).toContain(1901);
    expect(forMember).not.toContain(1902);
  });
});

describe('photo books', () => {
  it('cannot be made about someone the caller cannot see', async () => {
    const hidden = await person(member, { first_name: 'Bok-skjult', visibility: 'private' });
    await as(admin).post('/api/books').send({ title: 'Bok', contact_uuids: [hidden] }).expect(404);
    const preview = await as(admin).post('/api/books/preview').send({ contact_uuids: [hidden] }).expect(200);
    expect(preview.body.postCount).toBe(0);
  });

  it('leave out sensitive posts outside sensitive mode', async () => {
    const child = await person(admin, { first_name: 'Bokbarn' });
    await post(admin, { body: 'Første', about_contact_uuid: child });
    const touchy = await post(admin, { body: 'Andre', about_contact_uuid: child });
    await db('posts').where({ id: touchy.id }).update({ is_sensitive: true });

    const preview = await as(admin).post('/api/books/preview').send({ contact_uuids: [child] }).expect(200);
    expect(preview.body.postCount).toBe(1);

    const created = await as(admin).post('/api/books').send({ title: 'Bokbarn', contact_uuids: [child] }).expect(201);
    expect(created.body.book.layout_options.snapshot.postUuids).not.toContain(touchy.uuid);
    const data = await as(admin).get(`/api/books/${created.body.book.uuid}/data`).expect(200);
    expect(data.body.posts.map((p: { body: string }) => p.body)).toEqual(['Første']);
  });
});
