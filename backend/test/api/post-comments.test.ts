// Comments on a post (GET/POST/DELETE /api/posts/:uuid/comments) and turning a photo
// (POST /api/posts/:uuid/media/:id/rotate). The comment shape is v1's, which v2 reads too
// (shared/contracts PostComment). Written before the reading moved from the v1 route to
// domain/posts/queries.ts (listComments), and kept green after.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { CommentCreated, PostComments } from '../../src/contracts.ts';
import { as, createFamily, db, settle, type Family, type Member } from './helpers.ts';

let fam: Family;
let admin: Member, ola: Member, kari: Member;

beforeAll(async () => {
  fam = await createFamily(['Anne', 'Ola', 'Kari']);
  [admin, ola, kari] = fam.members as [Member, Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

async function newPost(author: Member, body: Record<string, unknown> = {}) {
  const res = await as(author)
    .post('/api/posts')
    .send({ body: 'Første snøen', ...body });
  expect(res.status).toBe(201);
  return res.body.post.uuid as string;
}

async function comment(member: Member, uuid: string, body: string) {
  const res = await as(member).post(`/api/posts/${uuid}/comments`).send({ body });
  expect(res.status).toBe(201);
  return CommentCreated.parse(res.body).comment;
}

describe('comments', () => {
  it('lists comments oldest first, with name, link and whose they are', async () => {
    const uuid = await newPost(ola);
    const first = await comment(ola, uuid, '  Så fint!  ');
    await comment(kari, uuid, 'Enig');

    expect(first).toMatchObject({ body: 'Så fint!', user: { first_name: 'Ola' }, is_own: true });
    expect(first.contact_uuid).toBe(ola.contactUuid);

    const res = await as(ola).get(`/api/posts/${uuid}/comments`);
    expect(res.status).toBe(200);
    const { comments } = PostComments.parse(res.body);
    expect(comments.map((c) => [c.body, c.user.first_name, c.contact_uuid, c.is_own])).toEqual([
      ['Så fint!', 'Ola', ola.contactUuid, true],
      ['Enig', 'Kari', kari.contactUuid, false]
    ]);
    // Own comments may be removed; others' only by the admin
    expect(comments.map((c) => c.can_delete)).toEqual([true, false]);
    const seen = PostComments.parse((await as(admin).get(`/api/posts/${uuid}/comments`)).body);
    expect(seen.comments.map((c) => [c.is_own, c.can_delete])).toEqual([
      [false, true],
      [false, true]
    ]);
  });

  it('counts comments on the timeline', async () => {
    const uuid = await newPost(ola);
    await comment(kari, uuid, 'Hei');
    await comment(ola, uuid, 'Hallo');
    const res = await as(ola).get(`/api/posts/${uuid}/view`);
    expect(res.body.post.comment_count).toBe(2);
  });

  it('refuses an empty comment and one on a post the member cannot see', async () => {
    const uuid = await newPost(ola);
    await as(kari).post(`/api/posts/${uuid}/comments`).send({ body: '   ' }).expect(400);
    const hidden = await newPost(ola, { visibility: 'private' });
    await as(kari).post(`/api/posts/${hidden}/comments`).send({ body: 'Hei' }).expect(404);
    await as(kari).get(`/api/posts/${hidden}/comments`).expect(404);
  });

  it('lets a member remove their own comment, not someone else’s', async () => {
    const uuid = await newPost(ola);
    const mine = await comment(kari, uuid, 'Min');
    const theirs = await comment(ola, uuid, 'Hans');

    await as(kari).delete(`/api/posts/${uuid}/comments/${theirs.id}`).expect(404);
    await as(kari).delete(`/api/posts/${uuid}/comments/${mine.id}`).expect(200);
    const left = PostComments.parse((await as(ola).get(`/api/posts/${uuid}/comments`)).body);
    expect(left.comments.map((c) => c.body)).toEqual(['Hans']);
  });

  it('lets the admin remove anyone’s comment', async () => {
    const uuid = await newPost(ola);
    const theirs = await comment(kari, uuid, 'Fjernes');
    await as(admin).delete(`/api/posts/${uuid}/comments/${theirs.id}`).expect(200);
    const left = PostComments.parse((await as(ola).get(`/api/posts/${uuid}/comments`)).body);
    expect(left.comments).toEqual([]);
  });
});

describe('turning a photo', () => {
  it('turns it into new files, so no cache shows the old one, and removes the old files', async () => {
    const uuid = await newPost(ola, { body: 'Bilde' });
    const png = await sharp({
      create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 40, b: 40 } }
    })
      .png()
      .toBuffer();
    const up = await as(ola)
      .post(`/api/posts/${uuid}/media`)
      .attach('media', png, { filename: 'wide.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    const [media] = up.body.media as { id: number; file_path: string; thumbnail_path: string }[];
    expect(media).toBeDefined();
    const root = config.uploads.dir;
    const onDisk = (p: string) => path.join(root, p.replace(/^\/uploads\//, ''));

    const res = await as(kari).post(`/api/posts/${uuid}/media/${media!.id}/rotate`);
    expect(res.status).toBe(200);
    const turned = res.body.media as { file_path: string; medium_path: string | null; thumbnail_path: string };
    expect(turned.file_path).not.toBe(media!.file_path);
    expect(turned.file_path).toMatch(/_r\d+\.webp$/);
    const meta = await sharp(await fs.readFile(onDisk(turned.file_path))).metadata();
    expect([meta.width, meta.height]).toEqual([20, 40]);
    await expect(fs.access(onDisk(media!.file_path))).rejects.toThrow();

    await settle(50);
    const view = await as(ola).get(`/api/posts/${uuid}/view`);
    expect(view.body.post.media[0].file_path).toBe(turned.file_path);

    // Turned again: one mark, not two
    const again = await as(ola).post(`/api/posts/${uuid}/media/${media!.id}/rotate`).expect(200);
    expect(again.body.media.file_path).toMatch(/media_\d+_0_r\d+\.webp$/);
  });

  it('refuses a photo on a post the member cannot see', async () => {
    const uuid = await newPost(ola, { visibility: 'private' });
    await as(kari).post(`/api/posts/${uuid}/media/1/rotate`).expect(404);
  });
});
