// Links from users are http(s) only (docs/security-network.md «Links from users»): a post's link card
// and a product's shop links are refused with any other scheme, and an old link card that
// holds one is not sent to v1 or v2. Also what a new post needs at all (PostInput).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member;

beforeAll(async () => {
  fam = await createFamily(['Ola']);
  [ola] = fam.members as [Member];
});

afterAll(async () => {
  await db.destroy();
});

const card = (url: string, image_url: string | null = null) => ({
  url,
  title: 'Tittel',
  description: null,
  image_url,
  site_name: null
});

describe('a new post with nothing in it', () => {
  it('is refused; text, a link card or photos to follow (has_media) are enough', async () => {
    const before = await db('posts').where({ tenant_id: fam.tenantId }).count({ n: '*' }).first();
    const empty = await as(ola).post('/api/posts').send({}).expect(400);
    expect(empty.body.fields).toHaveProperty('body');
    await as(ola).post('/api/posts').send({ body: '  \n ', visibility: 'family', place: 'Hjemme' }).expect(400);
    await as(ola).post('/api/posts').send({ body: '', has_media: false }).expect(400);
    expect(await db('posts').where({ tenant_id: fam.tenantId }).count({ n: '*' }).first()).toEqual(before);

    await as(ola).post('/api/posts').send({ body: '', has_media: true }).expect(201);
    await as(ola).post('/api/posts').send({ link_preview: card('https://example.com/c') }).expect(201);
  });
});

describe('a link card on a post', () => {
  it('is refused with a script address, as the link or the picture', async () => {
    for (const link_preview of [
      card('javascript:alert(document.cookie)'),
      card(' JavaScript:alert(1)'),
      card('data:text/html,<script>alert(1)</script>'),
      card('https://example.com', 'javascript:alert(1)'),
      card('https://example.com', '" onerror="alert(1)')
    ]) {
      await as(ola).post('/api/posts').send({ body: 'Se her', link_preview }).expect(400);
    }
    const res = await as(ola).post('/api/posts').send({ body: 'Se her', link_preview: card('https://example.com') });
    expect(res.status).toBe(201);
    await as(ola)
      .put(`/api/posts/${res.body.post.uuid as string}`)
      .send({ link_preview: card('javascript:alert(1)') })
      .expect(400);
  });

  it('takes http(s), and an empty picture from the scraper as none', async () => {
    const res = await as(ola)
      .post('/api/posts')
      .send({ body: 'Lenke', link_preview: card('https://example.com/a', '') })
      .expect(201);
    const view = await as(ola).get(`/api/posts/${res.body.post.uuid as string}/view`).expect(200);
    expect(view.body.post.link_preview).toMatchObject({ url: 'https://example.com/a' });
  });

  it('stored before the check, is left out when read (the post and the timeline)', async () => {
    const res = await as(ola)
      .post('/api/posts')
      .send({ body: 'Gammel', link_preview: card('https://example.com/b', 'https://example.com/b.jpg') })
      .expect(201);
    const uuid = res.body.post.uuid as string;
    const post = (await db('posts').where({ uuid }).first('id')) as { id: number };

    // A bad picture goes, the link stays
    await db('post_link_previews').where({ post_id: post.id }).update({ image_url: 'javascript:alert(1)' });
    let view = await as(ola).get(`/api/posts/${uuid}/view`).expect(200);
    expect(view.body.post.link_preview).toMatchObject({ url: 'https://example.com/b', image_url: null });

    // A bad link: no card at all
    await db('post_link_previews').where({ post_id: post.id }).update({ url: 'javascript:alert(1)' });
    view = await as(ola).get(`/api/posts/${uuid}/view`).expect(200);
    expect(view.body.post.link_preview).toBeNull();
    const timeline = await as(ola).get('/api/posts/timeline?scope=all').expect(200);
    const listed = (timeline.body.posts as { uuid: string; link_preview: unknown }[]).find((p) => p.uuid === uuid);
    expect(listed?.link_preview).toBeNull();
  });
});

describe('a product’s shop links', () => {
  it('are refused with a script address, and get https:// when typed without one', async () => {
    await as(ola).post('/api/gifts/products').send({ name: 'Lego', url: 'javascript:alert(1)' }).expect(400);
    const made = await as(ola).post('/api/gifts/products').send({ name: 'Lego', url: 'lego.com/set' }).expect(201);
    const uuid = (made.body.uuid ?? made.body.product?.uuid) as string;
    const product = (await db('gift_products').where({ uuid }).first('id', 'url')) as { id: number; url: string };
    expect(product.url).toBe('https://lego.com/set');

    await as(ola).put(`/api/gifts/products/${uuid}`).send({ url: 'data:text/html,x' }).expect(400);
    await as(ola).post(`/api/gifts/products/${uuid}/links`).send({ url: 'javascript:alert(1)' }).expect(400);
    await as(ola).post(`/api/gifts/products/${uuid}/links`).send({ url: 'https://shop.no/lego' }).expect(201);
    const links = (await db('gift_product_links').where({ product_id: product.id }).pluck('url')) as string[];
    expect(links).toEqual(['https://shop.no/lego']);
  });
});
