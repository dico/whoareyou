// Infoskjerm through v1's routes, as v2 uses them (web/src/lib/api/queries/signage.ts): a
// screen is made from the contract's input, listed, turned off and on, given a new link and
// deleted, each write telling open screens (signage.changed); the feed is read by
// its token without a login, and stops when the screen is off or the link is replaced. Only
// admins manage screens; a screen locked to addresses or countries answers others as if it
// did not exist. Strict contracts, so a field the API adds but the contract lacks fails here.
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
  const mediaOf = (rel: string) =>
    request(app).get(`/api/signage/media/${encodeURIComponent(screen.token ?? '')}?path=${encodeURIComponent(rel)}`);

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

  it('shows no post with a sensitive person in it, and no comment by one', async () => {
    const person = async (first_name: string) =>
      (await as(ola).post('/api/contacts').send({ first_name }).expect(201)).body.contact.uuid as string;
    const hidden = await person('Skjermet');
    const post = async (body: string, fields: object) => {
      const uuid = (
        await as(ola).post('/api/posts').send({ body, visibility: 'shared', post_date: '2026-04-01', ...fields }).expect(201)
      ).body.post.uuid as string;
      const row = await db('posts').where({ uuid }).first('id', 'tenant_id');
      const file = `posts/${uuid}/bilde.webp`;
      await db('post_media').insert({
        post_id: row.id,
        tenant_id: row.tenant_id,
        file_path: `/uploads/${file}`,
        thumbnail_path: `/uploads/${file}`,
        file_type: 'image/webp',
        file_size: 4,
        sort_order: 1
      });
      await fs.mkdir(path.dirname(path.join(config.uploads.dir, file)), { recursive: true });
      await fs.writeFile(path.join(config.uploads.dir, file), 'webp');
      return { uuid, file, id: row.id as number };
    };
    // About the sensitive one with Ella tagged, and the other way round
    const about = await post('Om den skjermede', { about_contact_uuid: hidden, contact_uuids: [ella] });
    const tagging = await post('Ella og den skjermede', { about_contact_uuid: ella, contact_uuids: [hidden] });
    const plain = await post('Bare Ella', { about_contact_uuid: ella });
    const by = await db('contacts').where({ uuid: hidden }).first('id');
    await db('post_comments').insert({ post_id: plain.id, tenant_id: tenantId, contact_id: by.id, user_id: ola.id, body: 'fra den skjermede' });
    const feed = async () => strictFeed.parse((await feedOf(screen.token ?? '').expect(200)).body).posts;
    const bodies = async () => (await feed()).map((p) => p.body);
    expect(await bodies()).toEqual(expect.arrayContaining(['Om den skjermede', 'Ella og den skjermede', 'Bare Ella']));
    await mediaOf(about.file).expect(200);

    await db('contacts').where({ uuid: hidden }).update({ is_sensitive: true });
    expect(await bodies()).toContain('Bare Ella');
    expect(JSON.stringify(await feed())).not.toMatch(/den skjermede/);
    await mediaOf(about.file).expect(404);
    await mediaOf(tagging.file).expect(404);
    await mediaOf(plain.file).expect(200);
    await db('posts').whereIn('uuid', [about.uuid, tagging.uuid, plain.uuid]).del();
  });

  it('answers 404 for a picture that cannot be read, and goes on', async () => {
    const row = await db('post_media').where('file_path', 'like', '%/ski.webp').orderBy('id', 'desc').first('file_path');
    const file = (row.file_path as string).replace('/uploads/', '');
    // A folder where the file should be: opening it fails after the checks
    await fs.rm(path.join(config.uploads.dir, file), { recursive: true, force: true });
    await fs.mkdir(path.join(config.uploads.dir, file), { recursive: true });
    await mediaOf(file).expect(404);
    await fs.rm(path.join(config.uploads.dir, file), { recursive: true, force: true });
    await feedOf(screen.token ?? '').expect(200);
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

describe('Infoskjerm: only admins, and only from where the screen allows', () => {
  let place: SignageScreen;
  const from = (token: string, ip: string) => feedOf(token).set('X-Forwarded-For', ip);
  const detailsOf = (row: { details: unknown } | undefined) =>
    (typeof row?.details === 'string' ? JSON.parse(row.details) : row?.details) as Record<string, unknown>;
  /** The screen's refused feed fetches in the log, oldest first. */
  const blocked = async (uuid: string) =>
    ((await db('audit_log')
      .where({ action: 'signage.blocked', tenant_id: tenantId })
      .orderBy('id')
      .select('details', 'ip_address')) as { details: unknown; ip_address: string }[]).filter(
      (r) => detailsOf(r).screen_uuid === uuid
    );

  it('refuses a member and a limited member everything about screens, but not the screen itself', async () => {
    const family = await createFamily(['Mor', 'Kari', 'Lise']);
    const [mor, kari, lise] = family.members as [Member, Member, Member];
    await as(mor).put(`/api/auth/members/${lise.uuid}`).send({ role: 'limited' }).expect(200);
    const person = (await as(mor).post('/api/contacts').send({ first_name: 'Barn' }).expect(201)).body.contact.uuid as string;
    const made = strictSaved.parse(
      (await as(mor).post('/api/signage').send({ name: 'Stua', contact_uuids: [person] }).expect(201)).body
    ).screen;
    for (const who of [kari, lise]) {
      await as(who).get('/api/signage').expect(403);
      await as(who).post('/api/signage').send({ name: 'Min', contact_uuids: [person] }).expect(403);
      await as(who).patch(`/api/signage/${made.uuid}`).send({ is_active: false }).expect(403);
      await as(who).post(`/api/signage/${made.uuid}/regenerate-token`).send({}).expect(403);
      await as(who).delete(`/api/signage/${made.uuid}`).expect(403);
    }
    expect(strictList.parse((await as(mor).get('/api/signage').expect(200)).body).screens[0]).toMatchObject({
      uuid: made.uuid,
      is_active: true
    });
    await feedOf(made.token ?? '').expect(200);
  });

  it('shows a screen locked to addresses only to them, and answers others as an unknown link', async () => {
    const res = await as(ola)
      .post('/api/signage')
      .send({ ...input, name: 'Hytta', allowed_ips: ' 203.0.113.0/24 ,198.51.100.7' })
      .expect(201);
    place = strictSaved.parse(res.body).screen;
    expect(place).toMatchObject({ allowed_ips: '203.0.113.0/24, 198.51.100.7', allowed_countries: null });
    const token = place.token ?? '';
    strictFeed.parse((await from(token, '203.0.113.42').expect(200)).body);
    await from(token, '198.51.100.7').expect(200);

    const refused = await from(token, '198.51.100.8').expect(404);
    const unknown = await from('no-such-token', '198.51.100.8').expect(404);
    expect(refused.body).toEqual(unknown.body);
    // Without X-Forwarded-For the tests come from loopback, which is not in the list either
    await feedOf(token).expect(404);
    await settle(50);
    const rows = await blocked(place.uuid);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.ip_address).toBe('198.51.100.8');
    expect(detailsOf(rows[0])).toMatchObject({ name: 'Hytta', reason: 'ip_blocked' });

    // Its pictures too, and a refused picture is not logged (one per picture would fill the log)
    const feed = strictFeed.parse((await from(token, '203.0.113.42').expect(200)).body);
    const rel = (feed.posts.find((p) => p.images.length)?.images[0]?.file_path ?? '').replace(/^\/uploads\//, '');
    const abs = path.join(config.uploads.dir, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, 'webp');
    const media = (ip: string) =>
      request(app)
        .get(`/api/signage/media/${encodeURIComponent(token)}?path=${encodeURIComponent(rel)}`)
        .set('X-Forwarded-For', ip);
    await media('203.0.113.42').expect(200);
    await media('198.51.100.8').expect(404);
    await settle(50);
    expect(await blocked(place.uuid)).toHaveLength(2);
  });

  it('shows a screen locked to countries on the local network, and refuses an address it can’t place', async () => {
    const res = await as(ola)
      .patch(`/api/signage/${place.uuid}`)
      .send({ ...input, name: 'Hytta', allowed_ips: '', allowed_countries: 'no, se ,NO' })
      .expect(200);
    expect(strictSaved.parse(res.body).screen).toMatchObject({ allowed_ips: null, allowed_countries: 'NO, SE' });
    const token = place.token ?? '';
    await feedOf(token).expect(200);
    await from(token, '192.168.1.20').expect(200);
    // A documentation address is in no country
    await from(token, '203.0.113.42').expect(404);
    await settle(50);
    const last = (await blocked(place.uuid)).at(-1);
    expect(last?.ip_address).toBe('203.0.113.42');

    // Changing where it may be shown from is in the log, with the lists
    const changes = (await db('audit_log')
      .where({ action: 'signage.places', tenant_id: tenantId })
      .select('details')) as { details: unknown }[];
    expect(changes.map(detailsOf)).toContainEqual(
      expect.objectContaining({ screen_uuid: place.uuid, allowed_ips: null, allowed_countries: 'NO, SE' })
    );

    // Emptied: from anywhere again
    const open = await as(ola)
      .patch(`/api/signage/${place.uuid}`)
      .send({ allowed_ips: null, allowed_countries: '' })
      .expect(200);
    expect(strictSaved.parse(open.body).screen).toMatchObject({ allowed_ips: null, allowed_countries: null });
    await from(token, '203.0.113.42').expect(200);
  });

  it('refuses lists it can’t read, and says which', async () => {
    for (const [field, value] of [
      ['allowed_ips', 'not-an-ip'],
      ['allowed_ips', '2001:db8::/32'],
      ['allowed_ips', '10.0.0.0/33'],
      ['allowed_ips', ['10.0.0.1']],
      ['allowed_countries', 'Norge'],
      ['allowed_countries', 'N1']
    ] as const) {
      const res = await as(ola).patch(`/api/signage/${place.uuid}`).send({ [field]: value });
      expect(res.status).toBe(400);
      expect(res.body.fields).toHaveProperty(field);
    }
    expect(strictList.parse((await as(ola).get('/api/signage').set('X-Forwarded-For', '203.0.113.99').expect(200)).body))
      .toMatchObject({ client_ip: '203.0.113.99', geo_ready: expect.any(Boolean) });
  });
});
