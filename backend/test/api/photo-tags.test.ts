// Tags on photos (docs/features.md «Photo tags»): a box on a post's photo or a profile picture,
// named by a person or by text. Seen with the photo; a person the caller cannot see (private
// to another member, or sensitive outside sensitive mode) is never named by a tag. A profile
// picture is cut from a tag without a new upload, and a turned photo turns its tags.
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Gallery,
  PhotoTag,
  PhotoTagSaved,
  PhotoTags,
  ProfilePhotoFromTag,
  TaggedPerson,
  TaggedPhoto,
  TaggedPhotos
} from '../../../shared/contracts/src/index.ts';
import { config } from '../../src/config/index.js';
import { generateAccessToken } from '../../src/utils/session.js';
import { app, as, createFamily, db, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member, kari: Member, per: Member;
const ids: Record<string, string> = {};
const media: Record<string, number> = {};

const strictTag = PhotoTag.extend({ person: TaggedPerson.strict().nullable() }).strict();
const strictTags = PhotoTags.extend({ tags: strictTag.array() }).strict();
const strictSaved = PhotoTagSaved.extend({ tag: strictTag }).strict();
const strictTagged = TaggedPhotos.extend({
  photos: TaggedPhoto.extend({ owner: TaggedPhoto.shape.owner.unwrap().strict().nullable() }).strict().array()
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

/** A real photo on a post (400×200), on disk, so it can be cut and turned. */
async function photo(postUuid: string, name: string) {
  const rel = `posts/${postUuid}/${name}.webp`;
  const abs = path.join(config.uploads.dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await sharp({ create: { width: 400, height: 200, channels: 3, background: '#4a7' } }).webp().toFile(abs);
  const row = (await db('posts').where({ uuid: postUuid }).first('id', 'tenant_id')) as { id: number; tenant_id: number };
  const [id] = await db('post_media').insert({
    post_id: row.id,
    tenant_id: row.tenant_id,
    file_path: `/uploads/${rel}`,
    thumbnail_path: `/uploads/${rel}`,
    file_type: 'image/webp',
    file_size: 1000,
    sort_order: 1
  });
  return id as number;
}

const box = { x: 0.1, y: 0.2, w: 0.2, h: 0.4 };

async function tag(by: Member, body: Record<string, unknown>, status = 201) {
  const res = await as(by).post('/api/photo-tags').send({ box, ...body }).expect(status);
  return status === 201 ? strictSaved.parse(res.body).tag : null;
}

async function tagsOn(by: Member, mediaId: number) {
  return strictTags.parse((await as(by).get(`/api/photo-tags?media=${mediaId}`).expect(200)).body).tags;
}

/** A session with sensitive mode on, as the profile page turns it on. */
async function sensitiveAuth(member: Member) {
  const user = await db('users').where({ id: member.id }).first();
  const sessionId = `00000000-0000-4000-9130-${String(member.id).padStart(12, '0')}`;
  await db('sessions').where({ uuid: sessionId }).del();
  await db('sessions').insert({
    uuid: sessionId,
    user_id: member.id,
    refresh_token_hash: `test-${sessionId}`,
    device_label: 'Test',
    ip_address: '127.0.0.1',
    is_active: true,
    expires_at: new Date(Date.now() + 86_400_000),
    show_sensitive_until: new Date(Date.now() + 3_600_000)
  });
  return `Bearer ${generateAccessToken(user, sessionId)}`;
}

beforeAll(async () => {
  fam = await createFamily(['Ola', 'Kari', 'Per']);
  [ola, kari, per] = fam.members as [Member, Member, Member];
  await as(ola)
    .put(`/api/auth/members/${per.uuid}`)
    .set({ 'X-Forwarded-For': '10.97.0.1' })
    .send({ role: 'limited' })
    .expect(200);
  await person(ola, 'Jonas');
  await person(ola, 'Marte');
  await person(kari, 'Hemmelig', { visibility: 'private' });
  await person(ola, 'Syk', { is_sensitive: true });

  await post(ola, 'family', { body: 'Hele familien', about_contact_uuid: ids.Jonas, post_date: '2026-06-01' });
  await post(kari, 'private', { body: 'Bare for Kari', visibility: 'private', post_date: '2026-06-02' });
  media.family = await photo(ids.family as string, 'family');
  media.private = await photo(ids.private as string, 'private');
});

afterAll(async () => {
  await db.destroy();
});

describe('tagging a photo', () => {
  it('names a person or anything else, once per person, inside the photo', async () => {
    const jonas = await tag(ola, { media: media.family, contact_uuid: ids.Jonas });
    expect(jonas).toMatchObject({ box, label: null, can_remove: true, can_use_as_profile: true });
    expect(jonas?.person?.uuid).toBe(ids.Jonas);
    const cabin = await tag(ola, { media: media.family, label: 'Hytta', box: { x: 0.6, y: 0.1, w: 0.3, h: 0.3 } });
    expect(cabin).toMatchObject({ person: null, label: 'Hytta', can_use_as_profile: false });

    await tag(kari, { media: media.family, contact_uuid: ids.Jonas }, 409);
    await tag(ola, { media: media.family, label: 'Ute', box: { x: 0.9, y: 0, w: 0.2, h: 0.2 } }, 400);
    await tag(ola, { media: media.family, contact_uuid: ids.Jonas, label: 'Begge' }, 400);

    const tags = await tagsOn(kari, media.family);
    expect(tags.map((t) => t.person?.first_name ?? t.label)).toEqual(['Jonas', 'Hytta']);
  });

  it('is only on photos the caller sees, of people the caller sees', async () => {
    await as(ola).get(`/api/photo-tags?media=${media.private}`).expect(404);
    await tag(ola, { media: media.private, label: 'Noe' }, 404);
    await tag(ola, { media: media.family, contact_uuid: ids.Hemmelig }, 404);

    // Kari tags her private person: she sees the tag, Ola does not learn the name
    await tag(kari, { media: media.family, contact_uuid: ids.Hemmelig, box: { x: 0.4, y: 0.5, w: 0.1, h: 0.2 } });
    expect((await tagsOn(kari, media.family)).some((t) => t.person?.uuid === ids.Hemmelig)).toBe(true);
    expect((await tagsOn(ola, media.family)).some((t) => t.person?.uuid === ids.Hemmelig)).toBe(false);
  });

  it('never names a sensitive person outside sensitive mode', async () => {
    const auth = await sensitiveAuth(ola);
    const res = await request(app)
      .post('/api/photo-tags')
      .set('Authorization', auth)
      .send({ media: media.family, contact_uuid: ids.Syk, box: { x: 0.3, y: 0.6, w: 0.1, h: 0.1 } })
      .expect(201);
    const sick = strictSaved.parse(res.body).tag;

    expect((await tagsOn(ola, media.family)).some((t) => t.uuid === sick.uuid)).toBe(false);
    const inMode = strictTags.parse(
      (await request(app).get(`/api/photo-tags?media=${media.family}`).set('Authorization', auth).expect(200)).body
    );
    expect(inMode.tags.some((t) => t.uuid === sick.uuid)).toBe(true);
    // Their tagged photos, and a profile picture from the tag, are not there either
    await as(ola).get(`/api/contacts/${ids.Syk}/tagged-photos`).expect(404);
    await as(ola).post(`/api/photo-tags/${sick.uuid}/profile-photo`).expect(404);
    await as(ola).delete(`/api/photo-tags/${sick.uuid}`).expect(404);
  });

  it('is removed by its maker, whoever may change the photo, or the tagged person', async () => {
    const byOla = await tag(ola, { media: media.family, label: 'Ballen', box: { x: 0, y: 0, w: 0.1, h: 0.1 } });
    // Per (limited) may not change Ola's post, nor remove Ola's tag on it
    await as(per).delete(`/api/photo-tags/${byOla?.uuid}`).expect(403);
    expect((await tagsOn(per, media.family)).find((t) => t.uuid === byOla?.uuid)?.can_remove).toBe(false);
    // ... but may remove a tag of himself, and his own tags
    const ofPer = await tag(ola, { media: media.family, contact_uuid: per.contactUuid, box: { x: 0.8, y: 0.7, w: 0.1, h: 0.2 } });
    await as(per).delete(`/api/photo-tags/${ofPer?.uuid}`).expect(204);
    const perOwn = await tag(per, { media: media.family, label: 'Sola', box: { x: 0.85, y: 0, w: 0.1, h: 0.1 } });
    await as(per).delete(`/api/photo-tags/${perOwn?.uuid}`).expect(204);
    // Ola wrote the post
    await as(ola).delete(`/api/photo-tags/${byOla?.uuid}`).expect(204);
    expect((await tagsOn(ola, media.family)).some((t) => t.uuid === byOla?.uuid)).toBe(false);
  });
});

describe('a tagged person’s page', () => {
  it('lists the photos they are tagged in, and the gallery has them', async () => {
    await post(kari, 'trip', { body: 'På tur', post_date: '2026-07-01' });
    media.trip = await photo(ids.trip as string, 'trip');
    await tag(kari, { media: media.trip, contact_uuid: ids.Marte });

    const { photos } = strictTagged.parse(
      (await as(ola).get(`/api/contacts/${ids.Marte}/tagged-photos`).expect(200)).body
    );
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({ media_id: media.trip, post_uuid: ids.trip, profile_id: null, owner: null });

    const gallery = Gallery.parse(
      (await as(ola).get(`/api/posts/gallery?contact=${ids.Marte}`).expect(200)).body
    );
    expect(gallery.images.map((i) => i.id)).toEqual([media.trip]);
  });
});

describe('a profile picture from a tag', () => {
  it('is cut from the stored photo and becomes the one in use, pointing back at the tag', async () => {
    const jonas = (await tagsOn(ola, media.family)).find((t) => t.person?.uuid === ids.Jonas);
    const res = await as(ola).post(`/api/photo-tags/${jonas?.uuid}/profile-photo`).expect(201);
    const { photo: made } = ProfilePhotoFromTag.parse(res.body);
    expect(made.is_primary).toBe(true);

    const row = await db('contact_photos').where({ id: made.id }).first();
    expect(row.photo_tag_id).toBe((await db('photo_tags').where({ uuid: jonas?.uuid }).first()).id);
    const file = path.join(config.uploads.dir, made.file_path.replace(/^\/uploads\//, ''));
    const meta = await sharp(file).metadata();
    // Square, around the box (80×80 px of the photo, with room around it)
    expect(meta.width).toBe(meta.height);
    expect(meta.width).toBe(112);

    const profile = (await as(ola).get(`/api/contacts/${ids.Jonas}/profile`).expect(200)).body as {
      photos: { id: number; is_primary: boolean }[];
    };
    expect(profile.photos[0]).toMatchObject({ id: made.id, is_primary: true });
  });
});

describe('turning a photo', () => {
  it('turns its tags with it', async () => {
    const before = (await tagsOn(ola, media.family)).find((t) => t.person?.uuid === ids.Jonas);
    await as(ola).post(`/api/posts/${ids.family}/media/${media.family}/rotate`).expect(200);
    const after = (await tagsOn(ola, media.family)).find((t) => t.person?.uuid === ids.Jonas);
    // (x 0.1, y 0.2, w 0.2, h 0.4) turned clockwise
    expect(before?.box).toEqual(box);
    expect(after?.box).toEqual({ x: 0.4, y: 0.1, w: 0.4, h: 0.2 });
  });
});
