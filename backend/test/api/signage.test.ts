// Infoskjerm through v1's routes, as v2 uses them (web/src/lib/api/queries/signage.ts): a
// screen is made from the contract's input, listed, turned off and on, given a new link and
// deleted, each write telling open screens (signage.changed); the feed is read by
// its token without a login, and stops when the screen is off or the link is replaced.
// Strict contracts, so a field the API adds but the contract lacks fails here.
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import {
  ApiErrorBody,
  SignageConfig,
  SignageFeed,
  SignageImage,
  SignageInput,
  SignagePost,
  SignageScreen,
  SignageScreenSaved,
  SignageScreens,
  SignageToken
} from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';

const strictSaved = SignageScreenSaved.extend({ screen: SignageScreen.strict() }).strict();
const strictList = SignageScreens.extend({ screens: SignageScreen.strict().array() }).strict();
const strictFeed = SignageFeed.extend({
  config: SignageConfig.strict(),
  posts: SignagePost.extend({
    images: SignageImage.strict().array(),
    comments: SignagePost.shape.comments.unwrap().element.strict().array().nullable()
  })
    .strict()
    .array()
}).strict();

let ola: Member;
let per: Member;
let tenantId: number;
let ella = '';
const heard: AppEvent[] = [];
let stopListening: () => void;

/** The events (type and data) sent while `work` ran. */
async function eventsOf(work: () => Promise<unknown>) {
  heard.length = 0;
  await work();
  await settle(50);
  return heard.map((e) => ({ type: e.type, ...e.data }));
}

const feedOf = (token: string) => request(app).get(`/api/signage/feed/${token}`);

let input: SignageInput;
const form = {
  name: ' Stua ',
  display_mode: 'slideshow',
  slide_interval: 20,
  show_body: true,
  show_contact_name: true,
  show_reactions: true,
  show_comments: true,
  show_date: true,
  max_posts: 3,
  feed_layout: 'horizontal',
  multi_image: 'collage',
  image_fit: 'cover',
  visibility_filter: 'shared',
  days_back: null,
  shuffle: false
};

beforeAll(async () => {
  const family = await createFamily(['Ola']);
  [ola] = family.members as [Member];
  tenantId = family.tenantId;
  [per] = (await createFamily(['Per'])).members as [Member];
  stopListening = on('*', (event) => {
    if (event.tenantId === tenantId) heard.push(event);
  });

  const person = await as(ola).post('/api/contacts').send({ first_name: 'Ella', last_name: 'Nordby' }).expect(201);
  ella = person.body.contact.uuid as string;
  input = SignageInput.parse({ ...form, contact_uuids: [ella] });

  // A post about Ella with a photo, a comment and a heart; and one with only text
  const post = await as(ola)
    .post('/api/posts')
    .send({ body: `Ski med @[${ella}:Ella]`, about_contact_uuid: ella, visibility: 'shared', post_date: '2026-02-01' })
    .expect(201);
  const uuid = post.body.post.uuid as string;
  const row = (await db('posts').where({ uuid }).first('id', 'tenant_id')) as { id: number; tenant_id: number };
  await db('post_media').insert({
    post_id: row.id,
    tenant_id: row.tenant_id,
    file_path: `/uploads/posts/${uuid}/ski.webp`,
    thumbnail_path: `/uploads/posts/${uuid}/ski_thumb.webp`,
    file_type: 'image/webp',
    file_size: 1000,
    sort_order: 1
  });
  await as(ola).post(`/api/posts/${uuid}/comments`).send({ body: 'Fin tur' }).expect(201);
  await as(ola).post(`/api/posts/${uuid}/reactions`).send({}).expect(200);
  await as(ola)
    .post('/api/posts')
    .send({ body: 'Bare tekst', about_contact_uuid: ella, visibility: 'shared', post_date: '2026-03-01' })
    .expect(201);
});

afterAll(async () => {
  stopListening();
  await db.destroy();
});

describe('Infoskjerm', () => {
  let screen: SignageScreen;

  it('makes a screen from the contract’s input, with its link, and tells open screens', async () => {
    const events = await eventsOf(async () => {
      const res = await as(ola).post('/api/signage').send(input).expect(201);
      screen = strictSaved.parse(res.body).screen;
    });
    expect(events).toEqual([{ type: 'signage.changed', uuid: screen.uuid }]);
    expect(screen).toMatchObject({
      name: 'Stua',
      is_active: true,
      contact_uuids: [ella],
      display_mode: 'slideshow',
      slide_interval: 20,
      multi_image: 'collage',
      image_fit: 'cover',
      days_back: null,
      last_accessed_at: null
    });
    expect(screen.token).toEqual(expect.any(String));

    const list = strictList.parse((await as(ola).get('/api/signage').expect(200)).body);
    expect(list.screens.map((s) => s.uuid)).toEqual([screen.uuid]);
    // Another family has no such screen
    expect(strictList.parse((await as(per).get('/api/signage').expect(200)).body).screens).toEqual([]);
    await as(per).patch(`/api/signage/${screen.uuid}`).send({ is_active: false }).expect(404);
  });

  it('shows the posts with pictures by the token, without a login', async () => {
    const feed = strictFeed.parse((await feedOf(screen.token ?? '').expect(200)).body);
    expect(feed.config).toMatchObject({ display_mode: 'slideshow', slide_interval: 20, image_fit: 'cover' });
    expect(feed.posts).toHaveLength(1);
    expect(feed.posts[0]).toMatchObject({
      body: `Ski med @[${ella}:Ella]`,
      contact_names: ['Ella'],
      author_name: 'Ola',
      images: [{ file_path: expect.stringMatching(/ski\.webp$/), thumbnail_path: expect.stringMatching(/ski_thumb\.webp$/) }],
      reactions: 1,
      comments: [{ body: 'Fin tur', author: 'Ola' }]
    });
    expect(feed.posts[0]?.post_date).toEqual(expect.any(String));

    // The feed with texts also has the post without pictures
    await as(ola).patch(`/api/signage/${screen.uuid}`).send({ ...input, display_mode: 'feed' }).expect(200);
    const cards = strictFeed.parse((await feedOf(screen.token ?? '').expect(200)).body);
    expect(cards.posts.map((p) => p.body)).toEqual(['Bare tekst', `Ski med @[${ella}:Ella]`]);

    const seen = strictList.parse((await as(ola).get('/api/signage').expect(200)).body);
    expect(seen.screens[0]?.last_accessed_at).toEqual(expect.any(String));
  });

  it('shows the pictures by the token in the path, without any cookie (a frame on another site sends none)', async () => {
    const feed = strictFeed.parse((await feedOf(screen.token ?? '').expect(200)).body);
    const filePath = feed.posts.find((p) => p.images.length)?.images[0]?.file_path ?? '';
    const rel = filePath.replace(/^\/uploads\//, '');
    const abs = path.join(config.uploads.dir, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, 'webp');
    // As the info screen asks for it (web/src/lib/api/queries/signage.ts), from a frame on another site
    const res = await request(app)
      .get(`/api/signage/media/${encodeURIComponent(screen.token ?? '')}?path=${encodeURIComponent(rel)}`)
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['set-cookie']).toBeUndefined();
    // /uploads itself needs the login (the app's media cookie), which the screen does not have
    await request(app).get(filePath).expect(401);
  });

  it('gives only pictures its own feed can show (404 for any other file, even one on disk)', async () => {
    const mediaOf = (rel: string) =>
      request(app).get(`/api/signage/media/${encodeURIComponent(screen.token ?? '')}?path=${encodeURIComponent(rel)}`);
    /** A post by `who` with a file (on disk too); returns the file's path under uploads. */
    async function postWithFile(who: Member, body: Record<string, unknown>, name: string, type = 'image/webp') {
      const res = await as(who).post('/api/posts').send(body).expect(201);
      const uuid = res.body.post.uuid as string;
      const row = (await db('posts').where({ uuid }).first('id', 'tenant_id')) as { id: number; tenant_id: number };
      const rel = `posts/${uuid}/${name}`;
      await db('post_media').insert({
        post_id: row.id,
        tenant_id: row.tenant_id,
        file_path: `/uploads/${rel}`,
        thumbnail_path: null,
        file_type: type,
        file_size: 10,
        sort_order: 1
      });
      const abs = path.join(config.uploads.dir, rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, 'data');
      return rel;
    }

    // The thumbnail of a picture in the feed loads too
    const feed = strictFeed.parse((await feedOf(screen.token ?? '').expect(200)).body);
    const thumb = (feed.posts.find((p) => p.images.length)?.images[0]?.thumbnail_path ?? '').replace(/^\/uploads\//, '');
    const thumbAbs = path.join(config.uploads.dir, thumb);
    await fs.mkdir(path.dirname(thumbAbs), { recursive: true });
    await fs.writeFile(thumbAbs, 'webp');
    await mediaOf(thumb).expect(200);

    // Another household's picture
    const otherPerson = (await as(per).post('/api/contacts').send({ first_name: 'Annen' }).expect(201)).body.contact
      .uuid as string;
    const foreign = await postWithFile(per, { body: 'Annen familie', about_contact_uuid: otherPerson }, 'x.webp');
    await mediaOf(foreign).expect(404);
    // A private post about Ella, in this household
    const secret = await postWithFile(
      ola,
      { body: 'Privat', about_contact_uuid: ella, visibility: 'private' },
      'privat.webp'
    );
    await mediaOf(secret).expect(404);
    // A document on the very post the screen shows
    const skiUuid = thumb.split('/')[1] ?? '';
    const ski = (await db('posts').where({ uuid: skiUuid }).first('id', 'tenant_id')) as { id: number; tenant_id: number };
    const doc = `posts/${skiUuid}/brev.pdf`;
    await db('post_media').insert({
      post_id: ski.id,
      tenant_id: ski.tenant_id,
      file_path: `/uploads/${doc}`,
      thumbnail_path: null,
      file_type: 'application/pdf',
      file_size: 10,
      sort_order: 2
    });
    await fs.writeFile(path.join(config.uploads.dir, doc), 'pdf');
    await mediaOf(doc).expect(404);
    // A file on disk that belongs to no post
    const loose = `contacts/${ella}/photo_1.webp`;
    await fs.mkdir(path.dirname(path.join(config.uploads.dir, loose)), { recursive: true });
    await fs.writeFile(path.join(config.uploads.dir, loose), 'webp');
    await mediaOf(loose).expect(404);
  });

  it('stops showing when turned off or given a new link', async () => {
    let off: unknown;
    const events = await eventsOf(async () => {
      off = (await as(ola).patch(`/api/signage/${screen.uuid}`).send({ is_active: false }).expect(200)).body;
    });
    expect(events).toEqual([{ type: 'signage.changed', uuid: screen.uuid }]);
    expect(strictSaved.parse(off).screen.is_active).toBe(false);
    ApiErrorBody.parse((await feedOf(screen.token ?? '').expect(404)).body);

    await as(ola).patch(`/api/signage/${screen.uuid}`).send({ is_active: true }).expect(200);
    const { token } = SignageToken.strict().parse(
      (await as(ola).post(`/api/signage/${screen.uuid}/regenerate-token`).send({}).expect(200)).body
    );
    expect(token).not.toBe(screen.token);
    await feedOf(screen.token ?? '').expect(404);
    await feedOf(token).expect(200);
  });

  it('gives a new screen the defaults v1 had, and cleans what it does not know', async () => {
    const res = await as(ola)
      .post('/api/signage')
      .send({ name: 'Gangen', contact_uuids: [ella], display_mode: 'tv', slide_interval: 999, max_posts: 0 })
      .expect(201);
    const made = strictSaved.parse(res.body).screen;
    expect(made).toMatchObject({
      display_mode: 'slideshow',
      slide_interval: 120,
      max_posts: 3,
      visibility_filter: 'shared',
      days_back: null,
      show_contact_name: true,
      show_date: true,
      show_body: false,
      show_reactions: false,
      show_comments: false,
      shuffle: false,
      include_sensitive: false,
      feed_layout: 'horizontal',
      multi_image: 'rotate',
      image_fit: 'contain'
    });
    // A change has only what is sent; an empty name or people list is left alone
    const changed = await as(ola)
      .patch(`/api/signage/${made.uuid}`)
      .send({ name: ' ', contact_uuids: [], show_date: false, days_back: 30 })
      .expect(200);
    expect(strictSaved.parse(changed.body).screen).toMatchObject({
      name: 'Gangen',
      contact_uuids: [ella],
      show_date: false,
      show_contact_name: true,
      days_back: 30
    });
    await as(ola).post('/api/signage').send({ name: ' ', contact_uuids: [ella] }).expect(400);
    await as(ola).post('/api/signage').send({ name: 'Uten folk', contact_uuids: [] }).expect(400);
    await as(ola).post('/api/signage').send({ name: 'Ukjent', contact_uuids: ['nope'] }).expect(404);
    await as(per).post(`/api/signage/${made.uuid}/regenerate-token`).send({}).expect(404);
    await as(ola).delete(`/api/signage/${made.uuid}`).expect(200);
  });

  it('deletes a screen, and its link stops working', async () => {
    const [current] = strictList.parse((await as(ola).get('/api/signage').expect(200)).body).screens;
    await as(ola).delete(`/api/signage/${screen.uuid}`).expect(200);
    expect(strictList.parse((await as(ola).get('/api/signage').expect(200)).body).screens).toEqual([]);
    await feedOf(current?.token ?? '').expect(404);
  });
});
