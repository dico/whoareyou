// Files under /uploads (app.js, middleware/uploads-access.js, utils/upload-types.js):
// - a document is stored under the extension of its type, never the client's file name,
//   and anything but a picture or video is a download, so no uploaded page, SVG or script
//   runs on the app's origin (files stored before this included);
// - every folder is checked: a gift's photo only for those who may see the gift (not the
//   person it is a surprise for), a group's pictures only in its household, and a folder
//   nobody listed not at all.
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member, kari: Member, per: Member;
let postUuid: string;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  [per] = (await createFamily(['Per'])).members as [Member];
  postUuid = (await as(ola).post('/api/posts').send({ body: 'Med vedlegg', visibility: 'shared' }).expect(201)).body.post
    .uuid as string;
});

afterAll(async () => {
  await db.destroy();
});

const file = (who: Member, url: string) => request(app).get(url).set('Authorization', `Bearer ${who.token}`);

/** Puts a file straight into the uploads folder, as an older upload would have left it. */
async function onDisk(rel: string, content: string | Buffer = 'x') {
  const abs = path.join(config.uploads.dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content);
  return `/uploads/${rel}`;
}

describe('documents', () => {
  it('are stored under the extension of their type, not the name they were sent with', async () => {
    const res = await as(ola)
      .post(`/api/posts/${postUuid}/media`)
      .attach('media', Buffer.from('<script>alert(1)</script>'), { filename: 'side.html', contentType: 'text/plain' })
      .expect(201);
    const stored = res.body.media[0].file_path as string;
    expect(stored).toMatch(/\.txt$/);
    expect(res.body.media[0].original_name).toBe('side.html');

    // Shown as the text it is (v1 previews text and PDFs in a frame), never as a page
    const served = await file(ola, stored).expect(200);
    expect(served.headers['content-type']).toMatch(/^text\/plain/);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
  });

  it.each(['html', 'svg', 'js', 'htm', 'xml'])('stored before as .%s are downloads of bytes, never shown', async (ext) => {
    const url = await onDisk(`posts/${postUuid}/doc_1_0.${ext}`, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const res = await file(ola, url).expect(200);
    expect(res.headers['content-disposition']).toBe('attachment');
    expect(res.headers['content-type']).toMatch(/^application\/octet-stream/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('a Word file is a download of its own type; PDFs and pictures are shown in the page', async () => {
    const word = await file(ola, await onDisk(`posts/${postUuid}/doc_3_0.docx`, 'PK')).expect(200);
    expect(word.headers['content-disposition']).toBe('attachment');
    expect(word.headers['content-type']).toMatch(/^application\/vnd\.openxmlformats/);
    const pdf = await file(ola, await onDisk(`posts/${postUuid}/doc_2_0.pdf`, '%PDF-1.4')).expect(200);
    expect(pdf.headers['content-disposition']).toBeUndefined();
    expect(pdf.headers['content-type']).toMatch(/^application\/pdf/);
    expect(pdf.headers['x-content-type-options']).toBe('nosniff');
    const picture = await file(ola, await onDisk(`posts/${postUuid}/media_1_0.webp`)).expect(200);
    expect(picture.headers['content-disposition']).toBeUndefined();
    expect(picture.headers['content-type']).toMatch(/^image\/webp/);
  });
});

describe('folders', () => {
  it('a gift’s photo is there for who may see the gift, not for the person it is a surprise for', async () => {
    const gift = (
      await as(ola)
        .post('/api/gifts/orders')
        .send({ title: 'Overraskelse', recipient_uuids: [kari.contactUuid], visibility: 'shared', status: 'purchased' })
        .expect(201)
    ).body.uuid as string;
    const url = await onDisk(`gifts/${gift}/gift_1.webp`);
    await file(ola, url).expect(200);
    await file(kari, url).expect(403);
    await file(per, url).expect(403);
    // A private idea is only for whoever made it
    const idea = (
      await as(kari).post('/api/gifts/orders').send({ title: 'Ide', visibility: 'private' }).expect(201)
    ).body.uuid as string;
    const ideaUrl = await onDisk(`gifts/${idea}/gift_2.webp`);
    await file(kari, ideaUrl).expect(200);
    await file(ola, ideaUrl).expect(403);
  });

  it('a group’s pictures stay in its household', async () => {
    const group = (await as(ola).post('/api/companies').send({ name: 'Lilleby skole', type: 'school' }).expect(201)).body
      .company.uuid as string;
    const url = await onDisk(`companies/${group}/logo_1.webp`);
    await file(kari, url).expect(200);
    await file(per, url).expect(403);
  });

  it('a folder nobody listed is refused', async () => {
    await file(ola, await onDisk('temp/upload-abc')).expect(403);
    await file(ola, await onDisk(`other/${postUuid}/x.webp`)).expect(403);
    await file(ola, await onDisk('loose.webp')).expect(403);
  });
});
