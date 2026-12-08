// Groups tagged on a post (post_groups, migration 111): «Fosen Utvikling var på julebord».
// The group is on the post, never its members: the group's timeline has the post, a member's
// does not, and «Medlemmer på den tiden» is worked out from the memberships' dates.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostGroupMembers, PostView, TimelinePage } from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member, kari: Member;
const ids: Record<string, string> = {};

async function person(first_name: string) {
  const res = await as(ola).post('/api/contacts').send({ first_name, last_name: 'Ås' }).expect(201);
  ids[first_name] = res.body.contact.uuid as string;
}

async function join(group: string, contact: string, extra: Record<string, unknown> = {}) {
  await as(ola)
    .post(`/api/companies/${group}/employees`)
    .send({ contact_uuid: contact, ...extra })
    .expect(201);
}

const timeline = async (query: string) =>
  TimelinePage.parse((await as(ola).get(`/api/posts/timeline?scope=all&${query}`).expect(200)).body);

beforeAll(async () => {
  const fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
  for (const name of ['Marte', 'Jonas', 'Per']) await person(name);
  const fosen = await as(ola).post('/api/companies').send({ name: 'FOSEN UTVIKLING AS', type: 'company' }).expect(201);
  const other = await as(ola).post('/api/companies').send({ name: 'Koret', type: 'club' }).expect(201);
  ids.Fosen = fosen.body.company.uuid as string;
  ids.Koret = other.body.company.uuid as string;
  await join(ids.Fosen, ids.Marte!, { start_date: '2020-01-01', end_date: '2022-12-31' });
  await join(ids.Fosen, ids.Jonas!, { start_date: '2023-01-01', title: 'Daglig leder' });
  await join(ids.Fosen, ids.Per!);

  const res = await as(ola)
    .post('/api/posts')
    .send({ body: 'FOSEN UTVIKLING AS var på julebord', post_date: '2021-12-10', group_uuids: [ids.Fosen] })
    .expect(201);
  ids.post = res.body.post.uuid as string;
});

afterAll(async () => {
  await db.destroy();
});

describe('tagging a group on a post', () => {
  it('stores the group, not its members, and names it on the post', async () => {
    const { post } = PostView.parse((await as(ola).get(`/api/posts/${ids.post}/view`).expect(200)).body);
    expect(post.groups).toEqual([{ uuid: ids.Fosen, name: 'FOSEN UTVIKLING AS', type: 'company', logo: null }]);
    expect(post.people).toEqual([]);
    expect(post.group).toBeNull();
    const tagged = await db('post_contacts').join('posts', 'post_contacts.post_id', 'posts.id').where('posts.uuid', ids.post);
    expect(tagged).toEqual([]);
  });

  it('shows the post on the group’s timeline, but not on a member’s', async () => {
    expect((await timeline(`group=${ids.Fosen}`)).posts.map((p) => p.uuid)).toContain(ids.post);
    expect((await timeline(`group=${ids.Koret}`)).posts.map((p) => p.uuid)).not.toContain(ids.post);
    expect((await timeline(`contact=${ids.Marte}`)).posts.map((p) => p.uuid)).not.toContain(ids.post);
    const page = (await as(ola).get(`/api/companies/${ids.Fosen}/page`).expect(200)).body as { post_count: number };
    expect(page.post_count).toBe(1);
  });

  it('works out who was in the group on the post’s day', async () => {
    const res = PostGroupMembers.strict().parse(
      (await as(ola).get(`/api/posts/${ids.post}/groups/${ids.Fosen}/members`).expect(200)).body
    );
    expect(res.date).toBe('2021-12-10');
    // Marte then (2020–2022), Per with no dates; Jonas started later
    expect(res.members.map((m) => m.first_name)).toEqual(['Marte', 'Per']);
    await as(ola).get(`/api/posts/${ids.post}/groups/${ids.Koret}/members`).expect(404);
  });

  it('changes the groups only when they are sent', async () => {
    await as(ola).put(`/api/posts/${ids.post}`).send({ body: 'Julebord på Fosen' }).expect(200);
    let { post } = PostView.parse((await as(ola).get(`/api/posts/${ids.post}/view`).expect(200)).body);
    expect(post.groups.map((g) => g.uuid)).toEqual([ids.Fosen]);

    await as(ola).put(`/api/posts/${ids.post}`).send({ group_uuids: [ids.Koret, 'no-such-group'] }).expect(200);
    ({ post } = PostView.parse((await as(ola).get(`/api/posts/${ids.post}/view`).expect(200)).body));
    expect(post.groups.map((g) => g.uuid)).toEqual([ids.Koret]);

    await as(ola).put(`/api/posts/${ids.post}`).send({ group_uuids: [] }).expect(200);
    ({ post } = PostView.parse((await as(ola).get(`/api/posts/${ids.post}/view`).expect(200)).body));
    expect(post.groups).toEqual([]);
  });

  it('follows the post’s visibility', async () => {
    const res = await as(ola)
      .post('/api/posts')
      .send({ body: 'Bare for meg', visibility: 'private', group_uuids: [ids.Fosen] })
      .expect(201);
    const uuid = res.body.post.uuid as string;
    await as(kari).get(`/api/posts/${uuid}/groups/${ids.Fosen}/members`).expect(404);
    const page = TimelinePage.parse(
      (await as(kari).get(`/api/posts/timeline?scope=all&group=${ids.Fosen}`).expect(200)).body
    );
    expect(page.posts.map((p) => p.uuid)).not.toContain(uuid);
  });
});
