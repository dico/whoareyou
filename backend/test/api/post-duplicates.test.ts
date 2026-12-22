// The same moment stored more than once (the MomentGarden import wrote one post per child):
// the lists show it as one card, the oldest post, about all the children and with each
// photo once; Opprydding («Like innlegg») shows the copies side by side with what a merge
// will do, and merges them into that post for real, doing just that.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MemoryDay,
  PostDuplicateDetail,
  PostDuplicates,
  PostsMerged,
  TimelinePage
} from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member; // admin
let kari: Member; // member, no clean-up
let tenantId: number;
const ids: Record<string, string> = {};
const heard: AppEvent[] = [];
let stopListening: () => void;

const MOMENT = 'Inspiserte bryllupslokale i Åfjord';
const AT = '2021-12-11 10:40:17';

async function person(first_name: string) {
  const res = await as(ola).post('/api/contacts').send({ first_name, last_name: 'Nordby' }).expect(201);
  ids[first_name] = res.body.contact.uuid as string;
}

async function post(label: string, body: Record<string, unknown>, by = ola) {
  const res = await as(by).post('/api/posts').send(body).expect(201);
  ids[label] = res.body.post.uuid as string;
}

const idOf = async (uuid: string) => ((await db('posts').where({ uuid }).first('id')) as { id: number }).id;

/** Rows on a post. */
async function count(table: string, postId: number): Promise<number> {
  const row = (await db(table).where({ post_id: postId }).count('* as n').first()) as { n: number | string };
  return Number(row.n);
}

/** A stored photo (the upload route needs real files). Copies have the same size. */
async function photo(label: string, name: string, file_size: number) {
  await db('post_media').insert({
    post_id: await idOf(ids[label] as string),
    tenant_id: tenantId,
    file_path: `/uploads/posts/${ids[label]}/${name}.webp`,
    thumbnail_path: null,
    file_type: 'image/webp',
    file_size,
    sort_order: 1
  });
}

async function moments() {
  const page = TimelinePage.parse((await as(ola).get('/api/posts/timeline?scope=all&limit=20').expect(200)).body);
  return page.posts.filter((p) => p.body === MOMENT);
}

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  tenantId = family.tenantId;
  stopListening = on('*', (event) => {
    if (event.tenantId === tenantId) heard.push(event);
  });
  await person('Teo');
  await person('Ailo');

  // One moment, once per child and once more for Ailo; the oldest (about Teo) is shown
  await post('teo', { body: MOMENT, post_date: AT, about_contact_uuid: ids.Teo });
  await post('ailo', { body: ` ${MOMENT} `, post_date: AT, about_contact_uuid: ids.Ailo });
  await post('ailo2', { body: MOMENT, post_date: AT, about_contact_uuid: ids.Ailo });
  // Not the same: another second, another text, no text
  await post('later', { body: MOMENT, post_date: '2021-12-11 10:40:18', about_contact_uuid: ids.Ailo });
  await post('other', { body: 'Noe annet', post_date: AT, about_contact_uuid: ids.Ailo });
  await post('empty1', { body: '', has_media: true, post_date: '2021-12-12 09:00:00' });
  await post('empty2', { body: '', has_media: true, post_date: '2021-12-12 09:00:00' });

  await photo('teo', 'a', 1000);
  await photo('ailo', 'a-copy', 1000);
  await photo('ailo', 'b', 2000);

  await as(kari).post(`/api/posts/${ids.ailo}/comments`).send({ body: 'Så fint!' }).expect(201);
  await as(ola).post(`/api/posts/${ids.teo}/reactions`).send({}).expect(200);
  await as(ola).post(`/api/posts/${ids.ailo}/reactions`).send({}).expect(200);
  await as(kari).post(`/api/posts/${ids.ailo2}/reactions`).send({}).expect(200);
});

afterAll(async () => {
  stopListening();
  await db.destroy();
});

describe('the lists show one card per moment', () => {
  it('shows the oldest post, about every child, with each photo once', async () => {
    const shown = await moments();
    expect(shown.map((p) => p.uuid)).toEqual([ids.later, ids.teo]);
    const card = shown[1];
    expect(card?.about?.uuid).toBe(ids.Teo);
    expect(card?.people.map((p) => p.uuid)).toEqual([ids.Ailo]);
    expect(card?.media.map((m) => m.file_path.split('/').at(-1))).toEqual(['a.webp', 'b.webp']);
  });

  it('shows the card on the page of a child whose copy is hidden', async () => {
    const page = TimelinePage.parse(
      (await as(ola).get(`/api/posts/timeline?scope=all&limit=20&contact=${ids.Ailo}`).expect(200)).body
    );
    expect(page.posts.filter((p) => p.body === MOMENT).map((p) => p.uuid)).toEqual([ids.later, ids.teo]);
  });

  it('keeps posts without text apart', async () => {
    const page = TimelinePage.parse((await as(ola).get('/api/posts/timeline?scope=all&limit=20').expect(200)).body);
    expect(page.posts.filter((p) => p.body === '')).toHaveLength(2);
  });

  it('shows one memory', async () => {
    const day = MemoryDay.parse((await as(ola).get('/api/posts/memories/day?date=2026-12-11').expect(200)).body);
    expect(day.posts.filter((p) => p.body === MOMENT).map((p) => p.uuid)).toEqual([ids.later, ids.teo]);
  });
});

describe('Opprydding: Like innlegg', () => {
  it('is for those who may clean up', async () => {
    await as(kari).get('/api/posts/duplicates').expect(403);
    await as(kari).get(`/api/posts/duplicates/${ids.ailo}`).expect(403);
    await as(kari).post('/api/posts/duplicates/merge').send({ uuids: [ids.ailo] }).expect(403);
  });

  it('lists the group, the oldest first', async () => {
    const { groups } = PostDuplicates.parse((await as(ola).get('/api/posts/duplicates').expect(200)).body);
    expect(groups).toHaveLength(1);
    const [group] = groups;
    expect(group?.posts.map((p) => p.uuid)).toEqual([ids.teo, ids.ailo, ids.ailo2]);
    expect(group?.people.map((p) => p.uuid)).toEqual([ids.Teo, ids.Ailo]);
    expect(group?.same_media).toBe(1);
    expect(group?.posts.map((p) => [p.media, p.comments, p.reactions])).toEqual([
      [1, 0, 1],
      [2, 1, 1],
      [0, 0, 1]
    ]);
    expect(group?.cover?.file_path).toMatch(/\/a\.webp$/);
  });

  let planned: PostDuplicateDetail['merge'] | undefined;

  it('shows the copies of a group side by side, and what merging will do', async () => {
    const detail = PostDuplicateDetail.parse(
      (await as(ola).get(`/api/posts/duplicates/${ids.ailo2}`).expect(200)).body
    );
    expect(detail.posts.map((p) => [p.uuid, p.about?.uuid, p.author])).toEqual([
      [ids.teo, ids.Teo, 'Ola Test'],
      [ids.ailo, ids.Ailo, 'Ola Test'],
      [ids.ailo2, ids.Ailo, 'Ola Test']
    ]);
    expect(detail.posts.map((p) => p.body)).toEqual([MOMENT, MOMENT, MOMENT]);
    // The photo on two copies is «the same»; the one only on Ailo's moves to Teo's
    const files = detail.posts.map((p) => p.media.map((m) => [m.file_path.split('/').at(-1), m.same, m.moves]));
    expect(files).toEqual([[['a.webp', true, false]], [['a-copy.webp', true, false], ['b.webp', false, true]], []]);
    expect(detail.posts[1]?.comments.map((c) => [c.name, c.body, c.moves])).toEqual([['Kari', 'Så fint!', true]]);
    expect(detail.people.map((p) => p.uuid)).toEqual([ids.Teo, ids.Ailo]);
    expect(detail.merge.added.map((p) => p.uuid)).toEqual([ids.Ailo]);
    planned = detail.merge;

    await as(ola).get(`/api/posts/duplicates/${ids.later}`).expect(404);
  });

  it('merges into the oldest post, whichever copy is named, as planned', async () => {
    heard.length = 0;
    const report = PostsMerged.parse(
      (await as(ola).post('/api/posts/duplicates/merge').send({ uuids: [ids.ailo2] }).expect(200)).body
    );
    expect(report).toEqual({
      groups: 1,
      removed: 2,
      people: 1,
      media_moved: 1,
      media_same: 1,
      comments_moved: 1,
      comments_same: 0,
      reactions_moved: 1,
      reactions_same: 1
    });
    // Just what «Like innlegg» said it would do
    expect({ ...planned, added: undefined, sensitive: undefined }).toEqual(report);
    expect(planned?.sensitive).toBe(false);

    const keep = await idOf(ids.teo as string);
    const tagged = (await db('post_contacts').where({ post_id: keep }).select('contact_id')) as { contact_id: number }[];
    const ailo = (await db('contacts').where({ uuid: ids.Ailo }).first('id')) as { id: number };
    expect(tagged.map((t) => t.contact_id)).toEqual([ailo.id]);
    expect(await count('post_comments', keep)).toBe(1);
    expect(await count('post_reactions', keep)).toBe(2);
    const files = (await db('post_media').where({ post_id: keep }).orderBy('sort_order').select('file_path')) as {
      file_path: string;
    }[];
    expect(files.map((f) => f.file_path.split('/').at(-1))).toEqual(['a.webp', 'b.webp']);

    // The copies are in the bin, with the photo that was a copy
    const gone = (await db('posts').whereIn('uuid', [ids.ailo, ids.ailo2]).select('deleted_at')) as {
      deleted_at: Date | null;
    }[];
    expect(gone.every((p) => p.deleted_at !== null)).toBe(true);
    expect(await count('post_media', await idOf(ids.ailo as string))).toBe(1);

    await settle();
    expect(heard.filter((e) => e.type === 'post.merged').map((e) => e.data)).toEqual([
      { kept: ids.teo, removed: [ids.ailo, ids.ailo2] }
    ]);
  });

  it('leaves one card with the same people and photos, and nothing to merge', async () => {
    const [, card] = await moments();
    expect(card?.uuid).toBe(ids.teo);
    expect(card?.people.map((p) => p.uuid)).toEqual([ids.Ailo]);
    expect(card?.media).toHaveLength(2);
    expect(card?.comment_count).toBe(1);
    expect(card?.reaction_count).toBe(2);
    const { groups } = PostDuplicates.parse((await as(ola).get('/api/posts/duplicates').expect(200)).body);
    expect(groups).toEqual([]);
    const again = PostsMerged.parse(
      (await as(ola).post('/api/posts/duplicates/merge').send({ uuids: [ids.teo] }).expect(200)).body
    );
    expect(again).toMatchObject({ groups: 0, removed: 0 });
  });
});
