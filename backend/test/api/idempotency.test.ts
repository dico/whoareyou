// A post or a photo sent again with the same Idempotency-Key (the composer after a network
// failure) is made once: the repeat gets the first answer (platform/idempotency.ts).
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member, kari: Member;

beforeAll(async () => {
  fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

const key = () => `test-${crypto.randomUUID()}`;
const postsWith = (body: string) =>
  db('posts').where({ tenant_id: fam.tenantId, body }).whereNull('deleted_at').count({ n: '*' });

function share(member: Member, body: string, idem?: string) {
  const req = as(member).post('/api/posts');
  return (idem ? req.set('Idempotency-Key', idem) : req).send({ body });
}

describe('Idempotency-Key', () => {
  it('makes a post once when it is sent again, also while the first is running', async () => {
    const k = key();
    const first = await share(ola, 'Første snøen', k).expect(201);
    const again = await share(ola, 'Første snøen', k).expect(201);
    expect(again.headers['idempotent-replayed']).toBe('true');
    expect(again.body.post.uuid).toBe(first.body.post.uuid);

    // Two at once: the second waits for the first's answer
    const k2 = key();
    const [a, b] = await Promise.all([share(ola, 'Skitur', k2), share(ola, 'Skitur', k2)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.post.uuid).toBe(b.body.post.uuid);

    expect(await postsWith('Første snøen')).toEqual([{ n: 1 }]);
    expect(await postsWith('Skitur')).toEqual([{ n: 1 }]);
  });

  it('is per user, and without a key every request counts', async () => {
    const k = key();
    const olas = await share(ola, 'Middag', k).expect(201);
    const karis = await share(kari, 'Middag', k).expect(201);
    expect(karis.body.post.uuid).not.toBe(olas.body.post.uuid);
    await share(ola, 'Middag').expect(201);
    expect(await postsWith('Middag')).toEqual([{ n: 3 }]);
  });

  it('lets the key go after an error, and refuses a key used for another request', async () => {
    const k = key();
    await as(ola).post('/api/posts').set('Idempotency-Key', k).send({ body: 42 }).expect(400);
    await share(ola, 'Etter feilen', k).expect(201);
    await as(ola).post('/api/posts/nope/media').set('Idempotency-Key', k).expect(422);
    await share(ola, 'For kort', 'kort').expect(400);
  });

  it('adds a photo once when it is sent again', async () => {
    const post = (await share(ola, 'Bilde', key()).expect(201)).body.post.uuid as string;
    const png = await sharp({
      create: { width: 30, height: 20, channels: 3, background: { r: 40, g: 90, b: 200 } }
    })
      .png()
      .toBuffer();
    const k = key();
    const upload = () =>
      as(ola)
        .post(`/api/posts/${post}/media`)
        .set('Idempotency-Key', k)
        .attach('media', png, { filename: 'is.png', contentType: 'image/png' });
    const first = await upload().expect(201);
    const again = await upload().expect(201);
    expect(again.body).toEqual(first.body);
    expect(first.body.media[0]).toHaveProperty('taken_at', null);
    const [{ n }] = (await db('post_media')
      .join('posts', 'posts.id', 'post_media.post_id')
      .where('posts.uuid', post)
      .count({ n: '*' })) as { n: number }[];
    expect(n).toBe(1);
  });
});
