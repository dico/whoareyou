// Posts with the same text at the same second are copies only when they have the same
// audience (domain/posts/duplicates.ts twinOf): the same visibility and circle, and for
// private posts the same writer. Otherwise merging them would show a private or circle post
// to everyone, or hide a shared one.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostDuplicates } from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member; // admin
let kari: Member; // member
const AT = '2022-03-04 12:00:00';
const MOMENT = 'Samme øyeblikk, ulike mottakere';

async function post(body: Record<string, unknown>, by = ola) {
  const res = await as(by).post('/api/posts').send({ body: MOMENT, post_date: AT, ...body }).expect(201);
  return res.body.post.uuid as string;
}

const row = (uuid: string) =>
  db('posts').where({ uuid }).first('visibility', 'deleted_at') as Promise<{
    visibility: string;
    deleted_at: Date | null;
  }>;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

describe('copies with different audiences', () => {
  it('are not one group, and merging one leaves the others as they are', async () => {
    const shared = await post({ visibility: 'shared' });
    const shared2 = await post({ visibility: 'shared' });
    const mine = await post({ visibility: 'private' });
    const mine2 = await post({ visibility: 'private' });
    // Kari's private copy: Ola never sees it, so it is no twin of his
    const karis = await post({ visibility: 'private' }, kari);
    const circle = await as(ola).post('/api/circles').send({ name: 'Nære', user_uuids: [ola.uuid] }).expect(201);
    const inCircle = await post({ visibility: 'circle', circle_uuid: circle.body.circle.uuid as string });

    const { groups } = PostDuplicates.parse((await as(ola).get('/api/posts/duplicates').expect(200)).body);
    const ours = groups.filter((g) => g.body === MOMENT).map((g) => g.posts.map((p) => p.uuid).sort());
    expect(ours).toHaveLength(2);
    expect(ours).toContainEqual([shared, shared2].sort());
    expect(ours).toContainEqual([mine, mine2].sort());

    // Merging the shared ones keeps the private and circle posts out of it
    await as(ola).post('/api/posts/duplicates/merge').send({ uuids: [shared2] }).expect(200);
    expect(await row(shared)).toMatchObject({ visibility: 'shared', deleted_at: null });
    expect((await row(shared2)).deleted_at).not.toBeNull();
    for (const uuid of [mine, mine2, inCircle, karis]) expect((await row(uuid)).deleted_at).toBeNull();

    // The private pair merges into a private post
    await as(ola).post('/api/posts/duplicates/merge').send({ uuids: [mine2] }).expect(200);
    expect(await row(mine)).toMatchObject({ visibility: 'private', deleted_at: null });
    expect((await row(inCircle)).deleted_at).toBeNull();
    expect(await row(karis)).toMatchObject({ visibility: 'private', deleted_at: null });
  });
});
