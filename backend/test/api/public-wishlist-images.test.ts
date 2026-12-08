// The pictures on a public wishlist link (GET /api/public/wishlists/:token/image): only a
// wished product's own picture, in that product's folder. A product's image_url is text a
// member can set, so pointed at a private post's picture (or anything else under /uploads)
// it must not be served to whoever has the link.
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member, kari: Member;

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

async function onDisk(rel: string) {
  const abs = path.join(config.uploads.dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, 'RIFF\0\0\0\0WEBPVP8 ');
  return `/uploads/${rel}`;
}

async function product(name: string, imageUrl: (uuid: string) => Promise<string>) {
  const uuid = (await as(ola).post('/api/gifts/products').send({ name }).expect(201)).body.product.uuid as string;
  await as(ola).put(`/api/gifts/products/${uuid}`).send({ image_url: await imageUrl(uuid) }).expect(200);
  return uuid;
}

describe('pictures on a shared wishlist', () => {
  it('are only the wished product’s own, never another file under /uploads', async () => {
    const secret = (
      await as(kari).post('/api/posts').send({ body: 'Bare for meg', visibility: 'private' }).expect(201)
    ).body.post.uuid as string;
    const own = await product('Ski', (uuid) => onDisk(`products/${uuid}/product_1.webp`));
    const stolen = await product('Lånt bilde', () => onDisk(`posts/${secret}/media_1_0.webp`));
    const climbing = await product('Klatring', (uuid) => Promise.resolve(`/uploads/products/${uuid}/../../posts/${secret}/media_1_0.webp`));

    const list = (await as(kari).post('/api/gifts/wishlists').send({ contact_uuid: kari.contactUuid, name: 'Ønsker' }).expect(201))
      .body.uuid as string;
    for (const [title, uuid] of [['Ski', own], ['Lånt bilde', stolen], ['Klatring', climbing]] as const) {
      await as(kari).post(`/api/gifts/wishlists/${list}/items`).send({ title, product_uuid: uuid }).expect(201);
    }
    const { token } = (await as(ola).post('/api/gifts/wishlist-shares').send({ contact_uuids: [kari.contactUuid] }).expect(201))
      .body as { token: string };

    const pub = (await request(app).get(`/api/public/wishlists/${token}`).expect(200)).body;
    const image = (title: string) =>
      (pub.people[0].items as { title: string; image: string }[]).find((i) => i.title === title)!.image;

    const shown = await request(app).get(image('Ski')).expect(200);
    expect(shown.headers['content-type']).toMatch(/^image\/webp/);
    await request(app).get(image('Lånt bilde')).expect(404);
    await request(app).get(image('Klatring')).expect(404);
  });
});
