// The map's photo layer (GET /api/posts/map), v1's map reading the same photos
// (GET /api/posts/geo), and one post as the timeline shows it (GET
// /api/posts/:uuid/view). Strict contracts, so a field the API adds but the
// contract lacks fails here.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MapPhoto,
  PhotoMap,
  PostMedia,
  PostPerson,
  PostView,
  TimelinePost
} from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member, kari: Member;
const ids: Record<string, string> = {};

const strictPhotos = PhotoMap.extend({
  photos: MapPhoto.extend({
    about: PostPerson.strict().nullable(),
    people: PostPerson.strict().array()
  })
    .strict()
    .array()
}).strict();

const strictView = PostView.extend({
  post: TimelinePost.extend({
    author: TimelinePost.shape.author.unwrap().strict().nullable(),
    about: PostPerson.strict().nullable(),
    group: TimelinePost.shape.group.unwrap().strict().nullable(),
    people: PostPerson.strict().array(),
    media: PostMedia.strict().array(),
    link_preview: TimelinePost.shape.link_preview.unwrap().strict().nullable()
  }).strict()
}).strict();

async function person(by: Member, first_name: string, extra: Record<string, unknown> = {}) {
  const res = await as(by).post('/api/contacts').send({ first_name, last_name: 'Nordby', ...extra }).expect(201);
  ids[first_name] = res.body.contact.uuid as string;
  return ids[first_name] as string;
}

async function post(by: Member, label: string, body: Record<string, unknown>) {
  const res = await as(by).post('/api/posts').send(body).expect(201);
  ids[label] = res.body.post.uuid as string;
  return ids[label] as string;
}

/** A photo on a post, as an upload with EXIF would store it (the upload route needs files). */
async function photo(postUuid: string, name: string, extra: Record<string, unknown> = {}) {
  const row = (await db('posts').where({ uuid: postUuid }).first('id', 'tenant_id')) as {
    id: number;
    tenant_id: number;
  };
  const [id] = await db('post_media').insert({
    post_id: row.id,
    tenant_id: row.tenant_id,
    file_path: `/uploads/posts/${postUuid}/${name}.webp`,
    thumbnail_path: `/uploads/posts/${postUuid}/${name}_thumb.webp`,
    file_type: 'image/webp',
    file_size: 1000,
    sort_order: 1,
    ...extra
  });
  return id as number;
}

const media: Record<string, number> = {};

beforeAll(async () => {
  fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
  const types = (await as(ola).get('/api/relationships/types').expect(200)).body.types as {
    id: number;
    name: string;
  }[];
  // Jonas is Ola's child: close. Marte is not.
  await person(ola, 'Jonas');
  await as(ola)
    .post('/api/relationships')
    .send({
      contact_uuid: ids.Jonas,
      related_contact_uuid: ola.contactUuid,
      relationship_type_id: types.find((t) => t.name === 'parent')?.id
    })
    .expect(201);
  await person(ola, 'Marte', { last_name: 'Haugen' });
  await person(kari, 'Hemmelig', { visibility: 'private' });

  await post(ola, 'ski', { body: `Jonas og @[${ids.Marte}:Marte] på ski`, about_contact_uuid: ids.Jonas, contact_uuids: [ids.Marte], post_date: '2026-02-01', place: 'Oppdal' });
  await post(ola, 'marte', { body: 'Marte på tur', about_contact_uuid: ids.Marte, post_date: '2026-03-01' });
  await post(kari, 'private', { body: 'Bare for Kari', visibility: 'private', post_date: '2026-04-01' });
  await post(kari, 'secret-person', { body: 'Om en hemmelig person', about_contact_uuid: ids.Hemmelig, post_date: '2026-05-01' });
  await post(ola, 'sensitive', { body: 'Sensitivt', is_sensitive: true, post_date: '2026-06-01' });

  media.ski = await photo(ids.ski as string, 'ski', { latitude: 62.5945, longitude: 9.6912, taken_at: '2026-01-31' });
  media.skiNoGps = await photo(ids.ski as string, 'ski2');
  media.marte = await photo(ids.marte as string, 'marte', { latitude: '63.4241000', longitude: '10.4402000' });
  media.zero = await photo(ids.marte as string, 'zero', { latitude: 0, longitude: 0 });
  media.video = await photo(ids.marte as string, 'video', { latitude: 63.1, longitude: 10.1, file_type: 'video/mp4' });
  media.private = await photo(ids.private as string, 'private', { latitude: 63.2, longitude: 10.2 });
  media.secretPerson = await photo(ids['secret-person'] as string, 'secret', { latitude: 63.3, longitude: 10.3 });
  media.sensitive = await photo(ids.sensitive as string, 'sensitive', { latitude: 63.4, longitude: 10.4 });
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/posts/map', () => {
  it('gives photos with a position on posts you can see, newest first', async () => {
    const { photos } = strictPhotos.parse((await as(ola).get('/api/posts/map').expect(200)).body);
    // Taken on 31 January first (taken_at), then by post date; no 0,0, video, private or sensitive post
    expect(photos.map((p) => p.id)).toEqual([media.ski, media.secretPerson, media.marte]);
    expect(photos[0]).toEqual({
      id: media.ski,
      post_uuid: ids.ski,
      latitude: 62.5945,
      longitude: 9.6912,
      file_path: `/uploads/posts/${ids.ski}/ski.webp`,
      medium_path: null,
      thumbnail_path: `/uploads/posts/${ids.ski}/ski_thumb.webp`,
      taken_at: '2026-01-31',
      post_date: expect.any(String),
      body: `Jonas og @[${ids.Marte}:Marte] på ski`,
      place: 'Oppdal',
      about: { uuid: ids.Jonas, first_name: 'Jonas', last_name: 'Nordby', avatar: null, close: true },
      people: [{ uuid: ids.Marte, first_name: 'Marte', last_name: 'Haugen', avatar: null, close: false }],
      close: true
    });
    // A post about someone Ola cannot see: the photo, without the person (and not close)
    expect(photos[1]).toMatchObject({ about: null, close: false });
    expect(photos[2]).toMatchObject({ latitude: 63.4241, longitude: 10.4402, about: { uuid: ids.Marte }, close: false });
  });

  it('shows your own private posts to you', async () => {
    const { photos } = strictPhotos.parse((await as(kari).get('/api/posts/map').expect(200)).body);
    expect(photos.map((p) => p.id)).toContain(media.private);
    expect(photos.find((p) => p.id === media.secretPerson)?.about?.uuid).toBe(ids.Hemmelig);
  });

  it('gives v1’s map the same photos in v1’s shape', async () => {
    const res = await as(ola).get('/api/posts/geo').expect(200);
    expect(res.body.photos.map((p: { post_uuid: string }) => p.post_uuid)).toEqual([ids.ski, ids['secret-person'], ids.marte]);
    expect(res.body.photos[0]).toEqual({
      thumbnail_path: `/uploads/posts/${ids.ski}/ski_thumb.webp`,
      file_path: `/uploads/posts/${ids.ski}/ski.webp`,
      latitude: 62.5945,
      longitude: 9.6912,
      taken_at: '2026-01-31',
      post_uuid: ids.ski,
      post_body: `Jonas og @[${ids.Marte}:Marte] på ski`,
      contact: { uuid: ids.Jonas, first_name: 'Jonas', last_name: 'Nordby' }
    });
  });
});

describe('GET /api/posts/:uuid/view', () => {
  it('gives one post as the timeline shows it', async () => {
    const { post } = strictView.parse((await as(ola).get(`/api/posts/${ids.ski}/view`).expect(200)).body);
    expect(post).toMatchObject({
      uuid: ids.ski,
      place: 'Oppdal',
      about: { uuid: ids.Jonas, close: true },
      people: [{ uuid: ids.Marte }],
      close: true
    });
    expect(post.media.map((m) => m.id)).toEqual([media.ski, media.skiNoGps]);
  });

  it('is 404 for a post you cannot see', async () => {
    await as(ola).get(`/api/posts/${ids.private}/view`).expect(404);
    await as(ola).get(`/api/posts/${ids.sensitive}/view`).expect(404);
    await as(ola).get('/api/posts/nothing/view').expect(404);
    await as(kari).get(`/api/posts/${ids.private}/view`).expect(200);
  });
});
