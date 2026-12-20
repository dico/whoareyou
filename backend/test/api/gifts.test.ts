// Gifts: products, events, gifts (orders), wishlists and share links, as v1's
// routes answer them. Written before the area moved into domain/gifts, so the
// move keeps what v1 relies on: the response shapes, the defaults (an idea is
// private, a given gift is shared, birthdays are about gifts received), who
// sees which gift (private gifts and the recipient's surprise), and that the
// public wishlist link keeps working. The last part covers what the move
// added: the contracts, one typed event per write, and the rules v2 needs.
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  FamilyMember,
  FamilyMembers,
  GiftEventDetail,
  GiftEventList,
  GiftEventSummary,
  GiftOrder,
  GiftOrderList,
  GiftProduct,
  GiftProductCreated,
  GiftProductDetail,
  GiftProductList,
  PublicWish,
  PublicWishlist,
  PublicWishPerson,
  Wishlist,
  WishlistDetail,
  WishlistItem,
  WishlistList,
  WishlistShareList
} from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
let tenantId: number;
const heard: AppEvent[] = [];
let stopListening: () => void;
let jonas: string; // a nephew: someone the family gives gifts to
let aud: string;
let company: string;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  tenantId = family.tenantId;
  stopListening = on('*', (event) => {
    if (event.tenantId === tenantId) heard.push(event);
  });
  const contact = async (first_name: string) =>
    (await as(ola).post('/api/contacts').send({ first_name, last_name: 'Nordby' }).expect(201)).body
      .contact.uuid as string;
  jonas = await contact('Jonas');
  aud = await contact('Aud');
  company = (await as(ola).post('/api/companies').send({ name: 'Jobben' }).expect(201)).body.company
    .uuid as string;
});

afterAll(async () => {
  stopListening();
  await db.destroy();
});

/** The events (type and data) sent while `work` ran, the v1 bridge's included. */
async function eventsOf(work: () => Promise<unknown>) {
  heard.length = 0;
  await work();
  await settle(50); // the bridge publishes when the response has finished
  return heard.map((e) => ({ type: e.type, ...e.data }));
}

async function newProduct(body: object): Promise<string> {
  return (await as(ola).post('/api/gifts/products').send(body).expect(201)).body.product.uuid as string;
}

async function newEvent(body: object): Promise<string> {
  return (await as(ola).post('/api/gifts/events').send(body).expect(201)).body.uuid as string;
}

async function newGift(body: object, who = ola): Promise<string> {
  return (await as(who).post('/api/gifts/orders').send(body).expect(201)).body.uuid as string;
}

async function ordersFor(query: string, who = ola) {
  return (await as(who).get(`/api/gifts/orders?${query}`).expect(200)).body.orders as Record<string, unknown>[];
}

describe('products', () => {
  it('POST needs a name, trims it and answers with the product', async () => {
    await as(ola).post('/api/gifts/products').send({ name: '  ' }).expect(400);
    const res = await as(ola)
      .post('/api/gifts/products')
      .send({ name: ' Lego Grotten ', default_price: 499, url: 'https://shop.example/lego' })
      .expect(201);
    expect(res.body.product).toEqual({
      uuid: expect.any(String),
      name: 'Lego Grotten',
      default_price: '499.00',
      url: 'https://shop.example/lego',
      image_url: null
    });
  });

  it('GET lists by name and searches', async () => {
    await newProduct({ name: 'Akebrett' });
    const all = (await as(ola).get('/api/gifts/products').expect(200)).body.products as { name: string }[];
    const names = all.map((p) => p.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const found = (await as(ola).get('/api/gifts/products?search=ake').expect(200)).body.products;
    expect(found).toEqual([
      {
        uuid: expect.any(String),
        name: 'Akebrett',
        description: null,
        url: null,
        image_url: null,
        default_price: null,
        currency_code: 'NOK',
        is_amount: false,
        created_at: expect.any(String),
        gift_count: 0
      }
    ]);
  });

  it('GET gives a product without a price what its newest gift cost (last_price)', async () => {
    const uuid = await newProduct({ name: 'Smellkyss' });
    await as(ola)
      .post('/api/gifts/orders')
      .send({ product_uuid: uuid, title: 'Smellkyss', price: 119, order_type: 'outgoing', status: 'given' })
      .expect(201);
    const [found] = (await as(ola).get('/api/gifts/products?search=Smellkyss').expect(200)).body.products;
    expect(found).toMatchObject({ default_price: null, last_price: '119.00' });
    const priced = await newProduct({ name: 'Smellkyss lakris', default_price: 99 });
    const list = (await as(ola).get('/api/gifts/products?search=lakris').expect(200)).body.products;
    expect(list.find((p: { uuid: string }) => p.uuid === priced)).not.toHaveProperty('last_price');
  });

  it('gift_count leaves out suggestions (outgoing, nobody to get it)', async () => {
    const uuid = await newProduct({ name: 'Bitstrekkersett' });
    await newGift({ product_uuid: uuid, title: 'Bitstrekkersett', order_type: 'outgoing', status: 'idea' });
    const count = async () =>
      (await as(ola).get('/api/gifts/products?search=Bitstrekker').expect(200)).body.products[0].gift_count;
    expect(await count()).toBe(0);
    await newGift({ product_uuid: uuid, recipient_uuids: [jonas], status: 'idea' });
    expect(await count()).toBe(1);
  });

  it('PUT changes what is sent, and 404 for a product that is not there', async () => {
    const uuid = await newProduct({ name: 'Bok', description: 'Om dinosaurer' });
    await as(ola).put(`/api/gifts/products/${uuid}`).send({ name: ' Dinobok ', default_price: 249 }).expect(200);
    const { product } = (await as(ola).get(`/api/gifts/products/${uuid}`).expect(200)).body;
    expect(product).toMatchObject({ name: 'Dinobok', description: 'Om dinosaurer', default_price: '249.00' });
    await as(ola).put('/api/gifts/products/nope').send({ name: 'X' }).expect(404);
  });

  it('links: add, list and delete; a link needs a URL', async () => {
    const uuid = await newProduct({ name: 'Kaffekvern' });
    await as(ola).post(`/api/gifts/products/${uuid}/links`).send({ store_name: 'Shop' }).expect(400);
    const { id } = (
      await as(ola)
        .post(`/api/gifts/products/${uuid}/links`)
        .send({ store_name: ' Kjøkkenbutikken ', url: ' https://k.example/kvern ', price: 899 })
        .expect(201)
    ).body;
    expect(id).toEqual(expect.any(Number));
    const links = (await as(ola).get(`/api/gifts/products/${uuid}/links`).expect(200)).body.links;
    expect(links).toEqual([{ id, store_name: 'Kjøkkenbutikken', url: 'https://k.example/kvern', price: '899.00' }]);
    await as(ola)
      .put(`/api/gifts/products/links/${id}`)
      .send({ store_name: 'Kjøkkenbutikken', url: 'https://k.example/kvern-2', price: 799 })
      .expect(200);
    expect((await as(ola).get(`/api/gifts/products/${uuid}/links`).expect(200)).body.links).toEqual([
      { id, store_name: 'Kjøkkenbutikken', url: 'https://k.example/kvern-2', price: '799.00' }
    ]);
    await as(ola).put(`/api/gifts/products/links/999999`).send({ url: 'https://x.example' }).expect(404);
    await as(ola).delete(`/api/gifts/products/links/${id}`).expect(200);
    expect((await as(ola).get(`/api/gifts/products/${uuid}/links`).expect(200)).body.links).toEqual([]);
  });

  it('shops: a new order; the top one becomes the product’s own link and price', async () => {
    const uuid = await newProduct({ name: 'Termos', url: 'https://a.example/termos', default_price: 300 });
    const add = async (url: string, price: number) =>
      (await as(ola).post(`/api/gifts/products/${uuid}/links`).send({ url, price }).expect(201)).body.id as number;
    const b = await add('https://b.example/termos', 250);
    const c = await add('https://c.example/termos', 280);
    // Not every shop, or one twice: refused.
    await as(ola).put(`/api/gifts/products/${uuid}/shops`).send({ order: [b, 'own'] }).expect(400);
    await as(ola).put(`/api/gifts/products/${uuid}/shops`).send({ order: [b, b, 'own'] }).expect(400);

    await as(ola).put(`/api/gifts/products/${uuid}/shops`).send({ order: [c, 'own', b] }).expect(200);
    const { product, links } = (await as(ola).get(`/api/gifts/products/${uuid}`).expect(200)).body;
    expect(product).toMatchObject({ url: 'https://c.example/termos', default_price: '280.00' });
    expect(links.map((l: { url: string; price: string }) => [l.url, l.price])).toEqual([
      ['https://a.example/termos', '300.00'],
      ['https://b.example/termos', '250.00']
    ]);

    // The shopping list puts a gift at «Skal kjøpes» under that shop.
    const gift = await newGift({ product_uuid: uuid, recipient_uuids: [jonas], order_type: 'outgoing', status: 'planned' });
    const { gifts } = (await as(ola).get('/api/gifts/shopping').expect(200)).body;
    expect(gifts.find((g: { uuid: string }) => g.uuid === gift)).toMatchObject({ shop: 'c.example', hidden_from: null });
    expect(gifts.every((g: { status: string }) => g.status === 'planned')).toBe(true);
  });

  it('?url= finds a product by its own address or one of its links (the extension: «finnes allerede»)', async () => {
    const own = await newProduct({ name: 'Hodelykt', url: 'https://butikk.example/hodelykt/' });
    const linked = await newProduct({ name: 'Termos' });
    await as(ola)
      .post(`/api/gifts/products/${linked}/links`)
      .send({ url: 'https://annen.example/termos-1l' })
      .expect(201);
    const byUrl = async (url: string) =>
      ((await as(ola).get(`/api/gifts/products?url=${encodeURIComponent(url)}`).expect(200)).body.products as {
        uuid: string;
      }[]).map((p) => p.uuid);
    expect(await byUrl('https://butikk.example/hodelykt')).toEqual([own]);
    expect(await byUrl('https://butikk.example/hodelykt/')).toEqual([own]);
    expect(await byUrl('https://annen.example/termos-1l')).toEqual([linked]);
    expect(await byUrl('https://annen.example/termos')).toEqual([]);
  });

  it('an uploaded picture becomes the product image', async () => {
    const uuid = await newProduct({ name: 'Genser' });
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#4f46e5' } })
      .png()
      .toBuffer();
    const res = await as(ola)
      .post(`/api/gifts/products/${uuid}/image`)
      .attach('image', png, { filename: 'genser.png', contentType: 'image/png' })
      .expect(200);
    expect(res.body.image_url).toMatch(new RegExp(`^/uploads/products/${uuid}/product_\\d+\\.webp$`));
    const { product } = (await as(ola).get(`/api/gifts/products/${uuid}`).expect(200)).body;
    expect(product.image_url).toBe(res.body.image_url);
  });

  it('the detail has the gifts and wishes that use it', async () => {
    const uuid = await newProduct({ name: 'Hodelykt' });
    const gift = await newGift({ product_uuid: uuid, recipient_uuids: [jonas], status: 'given' });
    const list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: jonas, name: 'Ønsker' }).expect(201))
      .body.uuid;
    await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Hodelykt', product_uuid: uuid }).expect(201);
    const body = (await as(ola).get(`/api/gifts/products/${uuid}`).expect(200)).body;
    expect(Object.keys(body).sort()).toEqual(['links', 'orders', 'product', 'wishlist_items']);
    expect(body.orders).toEqual([
      expect.objectContaining({
        uuid: gift,
        title: 'Hodelykt',
        status: 'given',
        visibility: expect.any(String),
        giver_name: null,
        givers: [],
        recipients: [expect.objectContaining({ type: 'contact', uuid: jonas, first_name: 'Jonas' })]
      })
    ]);
    expect(body.wishlist_items).toEqual([
      {
        id: expect.any(Number),
        wishlist_uuid: list,
        title: 'Hodelykt',
        notes: null,
        is_fulfilled: 0,
        contact_uuid: jonas,
        first_name: 'Jonas',
        last_name: 'Nordby',
        avatar: null
      }
    ]);
  });

  it('a new name reaches the wishes and gifts named after it, not those with a name of their own', async () => {
    const uuid = await newProduct({ name: 'Pique Polo Blå til Gutt | Kids Brand Store' });
    const same = await newGift({ product_uuid: uuid, recipient_uuids: [jonas] });
    const own = await newGift({ product_uuid: uuid, recipient_uuids: [jonas], title: 'Polo til Jonas' });
    const list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: jonas, name: 'Klær' }).expect(201))
      .body.uuid;
    await as(ola)
      .post(`/api/gifts/wishlists/${list}/items`)
      .send({ title: 'Pique Polo Blå til Gutt | Kids Brand Store', product_uuid: uuid })
      .expect(201);
    await as(ola).put(`/api/gifts/products/${uuid}`).send({ name: 'Pique polo, blå' }).expect(200);
    const orders = await ordersFor(`contact_uuid=${jonas}&limit=1000`);
    expect(orders.find((o) => o.uuid === same)?.title).toBe('Pique polo, blå');
    expect(orders.find((o) => o.uuid === own)?.title).toBe('Polo til Jonas');
    const { items } = (await as(ola).get(`/api/gifts/wishlists/${list}`).expect(200)).body;
    expect(items.map((i: { title: string }) => i.title)).toEqual(['Pique polo, blå']);
  });

  it('DELETE removes it, and the gifts keep their title', async () => {
    const uuid = await newProduct({ name: 'Puslespill' });
    const gift = await newGift({ product_uuid: uuid, recipient_uuids: [jonas] });
    await as(ola).delete(`/api/gifts/products/${uuid}`).expect(200);
    await as(ola).delete(`/api/gifts/products/${uuid}`).expect(404);
    const [order] = (await ordersFor(`contact_uuid=${jonas}&limit=1000`)).filter((o) => o.uuid === gift);
    expect(order).toMatchObject({ title: 'Puslespill', product_uuid: null });
  });
});

describe('events', () => {
  it('POST needs a name; birthdays are about gifts received, Christmas both ways', async () => {
    await as(ola).post('/api/gifts/events').send({ event_type: 'christmas' }).expect(400);
    const jul = await newEvent({ name: ' Jul 2025 ', event_type: 'christmas', event_date: '2025-12-24' });
    const bday = await newEvent({ name: 'Jonas 9 år', event_type: 'birthday', honoree_contact_uuid: jonas });
    const plain = await newEvent({ name: 'Noe', event_type: '' });
    const own = await newEvent({ name: 'Bryllup', event_type: 'wedding', directions: 'outgoing' });

    const event = async (uuid: string) => (await as(ola).get(`/api/gifts/events/${uuid}`).expect(200)).body.event;
    expect(await event(jul)).toMatchObject({ name: 'Jul 2025', event_type: 'christmas', directions: 'both', honorees: [] });
    expect(await event(bday)).toMatchObject({
      directions: 'incoming',
      honorees: [expect.objectContaining({ uuid: jonas, first_name: 'Jonas' })],
      honoree: expect.objectContaining({ uuid: jonas })
    });
    expect(await event(plain)).toMatchObject({ event_type: 'other', directions: 'both' });
    expect(await event(own)).toMatchObject({ directions: 'outgoing' });
  });

  it('GET lists newest first with gift counts and honorees, without ids', async () => {
    const e = await newEvent({
      name: 'Bryllup Aud og Jonas',
      event_type: 'wedding',
      event_date: '2031-06-01',
      honoree_contact_uuids: [aud, jonas]
    });
    await newGift({ title: 'Servise', event_uuid: e, recipient_uuids: [aud, jonas], status: 'purchased' });
    const { events } = (await as(ola).get('/api/gifts/events').expect(200)).body;
    const first = events[0];
    expect(first).toEqual({
      uuid: e,
      name: 'Bryllup Aud og Jonas',
      event_type: 'wedding',
      event_date: expect.any(String),
      notes: null,
      directions: 'incoming',
      created_at: expect.any(String),
      gift_count: 1,
      honorees: [
        { uuid: aud, first_name: 'Aud', last_name: 'Nordby', avatar: null },
        { uuid: jonas, first_name: 'Jonas', last_name: 'Nordby', avatar: null }
      ],
      honoree_uuid: aud,
      honoree_first_name: 'Aud',
      honoree_last_name: 'Nordby',
      honoree_avatar: null
    });
    const in2031 = (await as(ola).get('/api/gifts/events?year=2031').expect(200)).body.events;
    expect(in2031.map((x: { uuid: string }) => x.uuid)).toEqual([e]);
  });

  it('PUT changes fields, ignores a direction it does not know, and replaces honorees', async () => {
    const e = await newEvent({ name: 'Bursdag', event_type: 'birthday', honoree_contact_uuids: [jonas] });
    await as(ola)
      .put(`/api/gifts/events/${e}`)
      .send({ name: 'Bursdag Aud', directions: 'sideways', honoree_contact_uuids: [aud], notes: 'Kake' })
      .expect(200);
    const { event } = (await as(ola).get(`/api/gifts/events/${e}`).expect(200)).body;
    expect(event).toMatchObject({ name: 'Bursdag Aud', directions: 'incoming', notes: 'Kake' });
    expect(event.honorees.map((h: { uuid: string }) => h.uuid)).toEqual([aud]);
    await as(ola).put(`/api/gifts/events/${e}`).send({ honoree_contact_uuids: [] }).expect(200);
    expect((await as(ola).get(`/api/gifts/events/${e}`).expect(200)).body.event.honoree).toBeNull();
  });

  it('DELETE removes the event and leaves its gifts without one', async () => {
    const e = await newEvent({ name: 'Borte', event_type: 'other' });
    const gift = await newGift({ title: 'Blomster', event_uuid: e, recipient_uuids: [aud] });
    await as(ola).delete(`/api/gifts/events/${e}`).expect(200);
    await as(ola).get(`/api/gifts/events/${e}`).expect(404);
    await as(ola).delete(`/api/gifts/events/${e}`).expect(404);
    const [order] = (await ordersFor(`contact_uuid=${aud}&limit=1000`)).filter((o) => o.uuid === gift);
    expect(order).toMatchObject({ event_uuid: null });
  });
});

describe('gifts', () => {
  it('POST needs a title or a product; an idea is private, a given gift is shared', async () => {
    await as(ola).post('/api/gifts/orders').send({ recipient_uuids: [jonas] }).expect(400);
    const idea = await newGift({ title: ' Strikkesett ', recipient_uuids: [jonas] });
    const given = await newGift({ title: 'Ullsokker', recipient_uuids: [jonas], status: 'given' });
    const orders = await ordersFor(`contact_uuid=${jonas}&limit=1000`);
    expect(orders.find((o) => o.uuid === idea)).toMatchObject({
      title: 'Strikkesett',
      status: 'idea',
      order_type: 'outgoing',
      visibility: 'private',
      currency_code: 'NOK'
    });
    expect(orders.find((o) => o.uuid === given)).toMatchObject({ status: 'given', visibility: 'shared' });
  });

  it('a typed title becomes a product: the one of that name, or a new one (the owner, 11 Dec)', async () => {
    const productOf = async (table: 'gift_orders' | 'gift_wishlist_items', where: object) => {
      const row = (await db(table).where(where).first('product_id')) as { product_id: number | null };
      return row.product_id;
    };
    const named = async (name: string) =>
      (await db('gift_products').where({ tenant_id: tenantId, name }).select('id')) as { id: number }[];
    const first = await newGift({ title: 'Brettspill Terraforming', recipient_uuids: [jonas] });
    const again = await newGift({ title: 'brettspill terraforming', recipient_uuids: [aud] });
    const made = await named('Brettspill Terraforming');
    expect(made).toHaveLength(1);
    expect(await productOf('gift_orders', { uuid: first })).toBe(made[0]!.id);
    expect(await productOf('gift_orders', { uuid: again })).toBe(made[0]!.id);

    // Changing the gift to another typed title links that one instead.
    await as(ola).put(`/api/gifts/orders/${first}`).send({ title: 'Puslespill', product_uuid: null }).expect(200);
    expect(await productOf('gift_orders', { uuid: first })).toBe((await named('Puslespill'))[0]!.id);

    // A wish, added and changed, the same way.
    const list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: jonas, name: 'Ønsker' }).expect(201))
      .body.uuid as string;
    const wish = (await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'World of Warcraft' }).expect(201))
      .body.id as number;
    expect(await productOf('gift_wishlist_items', { id: wish })).toBe((await named('World of Warcraft'))[0]!.id);
    await as(ola).put(`/api/gifts/wishlists/${list}/items/${wish}`).send({ title: 'Lego', product_uuid: null }).expect(200);
    expect(await productOf('gift_wishlist_items', { id: wish })).toBe((await named('Lego'))[0]!.id);
  });

  it('the title comes from the product, and people and groups can give and get', async () => {
    const product = await newProduct({ name: 'Kaffekvern', image_url: 'https://img.example/k.jpg' });
    const e = await newEvent({ name: 'Jul 2024', event_type: 'christmas', event_date: '2024-12-24' });
    const gift = await newGift({
      product_uuid: product,
      event_uuid: e,
      status: 'given',
      order_type: 'incoming',
      price: 899,
      giver_uuids: [aud],
      giver_company_uuids: [company],
      recipient_uuids: [ola.contactUuid, kari.contactUuid]
    });
    const [order] = await ordersFor(`event_uuid=${e}`);
    expect(order).toEqual({
      uuid: gift,
      title: 'Kaffekvern',
      status: 'given',
      order_type: 'incoming',
      price: '899.00',
      currency_code: 'NOK',
      visibility: 'shared',
      created_at: expect.any(String),
      event_uuid: e,
      event_name: 'Jul 2024',
      event_date: expect.any(String),
      product_uuid: product,
      product_name: 'Kaffekvern',
      product_url: null,
      product_image_url: 'https://img.example/k.jpg',
      givers: expect.arrayContaining([
        { type: 'contact', uuid: aud, first_name: 'Aud', last_name: 'Nordby', avatar: null },
        { type: 'company', uuid: company, name: 'Jobben', avatar: null }
      ]),
      recipients: expect.arrayContaining([
        expect.objectContaining({ type: 'contact', uuid: ola.contactUuid }),
        expect.objectContaining({ type: 'contact', uuid: kari.contactUuid })
      ])
    });
    expect(order?.givers).toHaveLength(2);
  });

  it('GET filters by status and type, newest occasion first', async () => {
    const old = await newEvent({ name: 'Jul 2019', event_type: 'christmas', event_date: '2019-12-24' });
    const recent = await newEvent({ name: 'Jul 2023', event_type: 'christmas', event_date: '2023-12-24' });
    // Registered in the wrong order on purpose: history is imported long after the fact.
    const a = await newGift({ title: 'Nyere', event_uuid: recent, recipient_uuids: [aud], status: 'given' });
    const b = await newGift({ title: 'Eldre', event_uuid: old, recipient_uuids: [aud], status: 'given' });
    const uuids = (await ordersFor(`contact_uuid=${aud}&status=given&limit=1000`)).map((o) => o.uuid);
    expect(uuids.indexOf(a)).toBeLessThan(uuids.indexOf(b));
    const incoming = await ordersFor(`contact_uuid=${aud}&type=incoming&limit=1000`);
    expect(incoming.every((o) => o.order_type === 'incoming')).toBe(true);
  });

  it('a private gift is seen only by the one who made it', async () => {
    const secret = await newGift({ title: 'Hemmelig', recipient_uuids: [aud], visibility: 'private' });
    expect((await ordersFor(`contact_uuid=${aud}&limit=1000`)).some((o) => o.uuid === secret)).toBe(true);
    expect((await ordersFor(`contact_uuid=${aud}&limit=1000`, kari)).some((o) => o.uuid === secret)).toBe(false);
  });

  it('the recipient does not see a shared gift for them until it is given', async () => {
    const surprise = await newGift({
      title: 'Smykke',
      recipient_uuids: [kari.contactUuid],
      visibility: 'shared',
      status: 'purchased'
    });
    const seen = async () =>
      (await ordersFor(`contact_uuid=${kari.contactUuid}&limit=1000`, kari)).some((o) => o.uuid === surprise);
    expect(await seen()).toBe(false);
    expect((await ordersFor(`contact_uuid=${kari.contactUuid}&limit=1000`)).some((o) => o.uuid === surprise)).toBe(true);
    await as(ola).patch(`/api/gifts/orders/${surprise}/status`).send({ status: 'given' }).expect(200);
    expect(await seen()).toBe(true);
  });

  it('the occasion list counts only the gifts you may see', async () => {
    const e = await newEvent({ name: 'Jul 2027', event_type: 'christmas', event_date: '2027-12-24' });
    await newGift({ title: 'Hemmelig', event_uuid: e, recipient_uuids: [aud], visibility: 'private' });
    await newGift({
      title: 'Smykke',
      event_uuid: e,
      recipient_uuids: [kari.contactUuid],
      visibility: 'shared',
      status: 'purchased'
    });
    const count = async (who: typeof ola) =>
      ((await as(who).get('/api/gifts/events').expect(200)).body.events as { uuid: string; gift_count: number }[]).find(
        (x) => x.uuid === e
      )?.gift_count;
    expect(await count(ola)).toBe(2);
    // Kari sees neither Ola's private idea nor the surprise for her, so neither is counted.
    expect(await count(kari)).toBe(0);
  });

  it('PUT changes what is sent; marking it given shares it; people are replaced together', async () => {
    const product = await newProduct({ name: 'Genser' });
    const e = await newEvent({ name: 'Jul 2026', event_type: 'christmas', event_date: '2026-12-24' });
    const gift = await newGift({ title: 'Genser', recipient_uuids: [jonas], giver_uuids: [ola.contactUuid] });
    await as(ola)
      .put(`/api/gifts/orders/${gift}`)
      .send({ price: 349, notes: 'Str. 140', event_uuid: e, product_uuid: product, status: 'given' })
      .expect(200);
    let [order] = (await ordersFor(`event_uuid=${e}`)).filter((o) => o.uuid === gift);
    expect(order).toMatchObject({ price: '349.00', status: 'given', visibility: 'shared', product_uuid: product });
    expect(order?.givers).toHaveLength(1);

    await as(ola).put(`/api/gifts/orders/${gift}`).send({ recipient_uuids: [aud] }).expect(200);
    [order] = (await ordersFor(`event_uuid=${e}`)).filter((o) => o.uuid === gift);
    expect((order?.recipients as { uuid: string }[]).map((r) => r.uuid)).toEqual([aud]);
    expect(order?.givers).toEqual([]);

    await as(ola).put(`/api/gifts/orders/${gift}`).send({ event_uuid: '', product_uuid: null }).expect(200);
    [order] = (await ordersFor(`contact_uuid=${aud}&limit=1000`)).filter((o) => o.uuid === gift);
    // No product: the product named by the title (everything is a product).
    expect(order).toMatchObject({ event_uuid: null, product_uuid: expect.any(String), title: 'Genser' });
    await as(ola).put('/api/gifts/orders/nope').send({ price: 1 }).expect(404);
  });

  it('PATCH status needs a status and answers with the visibility', async () => {
    const gift = await newGift({ title: 'Bok', recipient_uuids: [jonas] });
    await as(ola).patch(`/api/gifts/orders/${gift}/status`).send({}).expect(400);
    const res = await as(ola).patch(`/api/gifts/orders/${gift}/status`).send({ status: 'wrapped' }).expect(200);
    expect(res.body).toEqual({ message: 'Status updated', visibility: 'private' });
    const given = await as(ola).patch(`/api/gifts/orders/${gift}/status`).send({ status: 'given' }).expect(200);
    expect(given.body.visibility).toBe('shared');
  });

  it('DELETE removes the gift', async () => {
    const gift = await newGift({ title: 'Borte', recipient_uuids: [jonas] });
    await as(ola).delete(`/api/gifts/orders/${gift}`).expect(200);
    await as(ola).delete(`/api/gifts/orders/${gift}`).expect(404);
  });

  it('the event detail has its gifts with people', async () => {
    const e = await newEvent({ name: 'Jul 2027', event_type: 'christmas', event_date: '2027-12-24' });
    const gift = await newGift({ title: 'Akebrett', event_uuid: e, recipient_uuids: [jonas], status: 'purchased' });
    const body = (await as(ola).get(`/api/gifts/events/${e}`).expect(200)).body;
    expect(body.event).toEqual({
      uuid: e,
      name: 'Jul 2027',
      event_type: 'christmas',
      event_date: expect.any(String),
      notes: null,
      directions: 'both',
      honorees: [],
      honoree: null
    });
    expect(body.gifts).toEqual([
      expect.objectContaining({
        uuid: gift,
        title: 'Akebrett',
        status: 'purchased',
        visibility: 'private',
        created_by: ola.id,
        notes: null,
        product_uuid: expect.any(String),
        recipients: [expect.objectContaining({ uuid: jonas })],
        givers: []
      })
    ]);
  });
});

describe('wishlists', () => {
  it('POST needs a person and a name; 404 for someone who is not there', async () => {
    await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: aud }).expect(400);
    await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: 'nope', name: 'Ønsker' }).expect(404);
    const uuid = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: aud, name: ' Ønsker ' }).expect(201))
      .body.uuid;
    const { wishlists } = (await as(ola).get(`/api/gifts/wishlists?contact_uuid=${aud}`).expect(200)).body;
    expect(wishlists).toEqual([
      {
        uuid,
        name: 'Ønsker',
        is_default: 0,
        visibility: 'shared',
        created_at: expect.any(String),
        contact_uuid: aud,
        first_name: 'Aud',
        last_name: 'Nordby',
        item_count: 0
      }
    ]);
  });

  it('items: open ones first by priority, then fulfilled; change and delete', async () => {
    const list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: kari.contactUuid, name: 'Ønsker' }))
      .body.uuid as string;
    const add = async (body: object) =>
      (await as(ola).post(`/api/gifts/wishlists/${list}/items`).send(body).expect(201)).body.id as number;
    await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ notes: 'x' }).expect(400);
    const low = await add({ title: ' Bok ' });
    const high = await add({ title: 'Ski', priority: 5, notes: 'Langrenn' });
    const done = await add({ title: 'Lue' });
    await as(ola).put(`/api/gifts/wishlists/${list}/items/${done}`).send({ is_fulfilled: true }).expect(200);

    const body = (await as(ola).get(`/api/gifts/wishlists/${list}`).expect(200)).body;
    expect(body.wishlist).toEqual({
      uuid: list,
      name: 'Ønsker',
      contact_uuid: kari.contactUuid,
      first_name: 'Kari',
      last_name: 'Test'
    });
    expect(body.items.map((i: { id: number }) => i.id)).toEqual([high, low, done]);
    expect(body.items[0]).toEqual({
      id: high,
      title: 'Ski',
      priority: 5,
      notes: 'Langrenn',
      is_fulfilled: 0,
      on_shared_links: 1,
      product_uuid: expect.any(String),
      product_url: null,
      product_image_url: null,
      default_price: null,
      product_description: null
    });

    await as(ola).put(`/api/gifts/wishlists/${list}/items/${low}`).send({ notes: 'Krim' }).expect(200);
    await as(ola).delete(`/api/gifts/wishlists/${list}/items/${high}`).expect(200);
    const after = (await as(ola).get(`/api/gifts/wishlists/${list}`).expect(200)).body.items;
    expect(after.map((i: { id: number; notes: string | null }) => [i.id, i.notes])).toEqual([
      [low, 'Krim'],
      [done, null]
    ]);
    const counted = (await as(ola).get(`/api/gifts/wishlists?contact_uuid=${kari.contactUuid}`)).body.wishlists[0];
    expect(counted.item_count).toBe(2);
  });

  it('share links cover one or more people; the public page shows open wishes until revoked', async () => {
    await as(ola).post('/api/gifts/wishlist-shares').send({ contact_uuids: [] }).expect(400);
    await as(ola).post('/api/gifts/wishlist-shares').send({ contact_uuids: ['nope'] }).expect(404);
    const created = (
      await as(ola)
        .post('/api/gifts/wishlist-shares')
        .send({ contact_uuids: [kari.contactUuid], note: '  Delt med bestemor  ' })
        .expect(201)
    ).body;
    expect(created).toEqual({ uuid: expect.any(String), token: expect.any(String) });
    const notes = async () =>
      ((await as(ola).get('/api/gifts/wishlist-shares').expect(200)).body.shares as { note: string | null }[]).map(
        (s) => s.note
      );
    expect(await notes()).toEqual(['Delt med bestemor']);

    // The note is for the household: the public page does not have it.
    const pub = (await request(app).get(`/api/public/wishlists/${created.token}`).expect(200)).body;
    expect(JSON.stringify(pub)).not.toContain('bestemor');
    expect(pub.people).toHaveLength(1);
    expect(pub.people[0]).toMatchObject({ first_name: 'Kari' });
    expect(pub.people[0].items.map((i: { title: string }) => i.title)).toEqual(['Bok']);

    // A PUT without a note keeps it; with one it changes, and empty takes it away.
    await as(ola)
      .put(`/api/gifts/wishlist-shares/${created.uuid}`)
      .send({ contact_uuids: [kari.contactUuid, aud] })
      .expect(200);
    expect(await notes()).toEqual(['Delt med bestemor']);
    await as(ola)
      .put(`/api/gifts/wishlist-shares/${created.uuid}`)
      .send({ contact_uuids: [kari.contactUuid, aud], note: 'x'.repeat(201) })
      .expect(400);
    await as(ola)
      .put(`/api/gifts/wishlist-shares/${created.uuid}`)
      .send({ contact_uuids: [kari.contactUuid, aud], note: '   ' })
      .expect(200);
    expect(await notes()).toEqual([null]);
    await as(ola)
      .put(`/api/gifts/wishlist-shares/${created.uuid}`)
      .send({ contact_uuids: [kari.contactUuid, aud], note: 'Delt med Aud' })
      .expect(200);
    const { shares } = (await as(ola).get('/api/gifts/wishlist-shares').expect(200)).body;
    expect(shares).toEqual([
      {
        uuid: created.uuid,
        token: created.token,
        note: 'Delt med Aud',
        created_at: expect.any(String),
        contacts: [
          { uuid: aud, first_name: 'Aud', last_name: 'Nordby' },
          { uuid: kari.contactUuid, first_name: 'Kari', last_name: 'Test' }
        ]
      }
    ]);

    await as(ola).delete(`/api/gifts/wishlist-shares/${created.uuid}`).expect(200);
    await as(ola).delete(`/api/gifts/wishlist-shares/${created.uuid}`).expect(404);
    await request(app).get(`/api/public/wishlists/${created.token}`).expect(404);
  });

  it('anyone in the household may stop a link, not only the one who made it', async () => {
    const theirs = (await as(ola).post('/api/gifts/wishlist-shares').send({ contact_uuids: [kari.contactUuid] }).expect(201))
      .body;
    await as(kari).delete(`/api/gifts/wishlist-shares/${theirs.uuid}`).expect(200);
    await request(app).get(`/api/public/wishlists/${theirs.token}`).expect(404);
  });

  it('a wish kept at home is not on the links; the rest are', async () => {
    // Kari's list from above (the one her links show: «Bok» is on it).
    const lists = (await as(ola).get(`/api/gifts/wishlists?contact_uuid=${kari.contactUuid}`).expect(200)).body
      .wishlists as { uuid: string }[];
    let list = '';
    for (const l of lists) {
      const items = (await as(ola).get(`/api/gifts/wishlists/${l.uuid}`).expect(200)).body.items as { title: string }[];
      if (items.some((i) => i.title === 'Bok')) list = l.uuid;
    }
    const home = (await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Dyr sykkel', on_shared_links: false }).expect(201))
      .body.id as number;
    const out = (await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Lue' }).expect(201)).body.id as number;
    const items = (await as(ola).get(`/api/gifts/wishlists/${list}`).expect(200)).body.items as { id: number; on_shared_links: boolean | number }[];
    expect(Boolean(items.find((i) => i.id === home)?.on_shared_links)).toBe(false);
    expect(Boolean(items.find((i) => i.id === out)?.on_shared_links)).toBe(true);

    const link = (await as(ola).post('/api/gifts/wishlist-shares').send({ contact_uuids: [kari.contactUuid] }).expect(201)).body;
    const titles = async () =>
      ((await request(app).get(`/api/public/wishlists/${link.token}`).expect(200)).body.people[0].items as { title: string }[]).map(
        (i) => i.title
      );
    expect(await titles()).toContain('Lue');
    expect(await titles()).not.toContain('Dyr sykkel');
    await request(app).get(`/api/public/wishlists/${link.token}/image?item=${home}`).expect(404);

    // Back on the links, and off again.
    await as(ola).put(`/api/gifts/wishlists/${list}/items/${home}`).send({ on_shared_links: true }).expect(200);
    expect(await titles()).toContain('Dyr sykkel');
    await as(ola).put(`/api/gifts/wishlists/${list}/items/${out}`).send({ on_shared_links: false }).expect(200);
    expect(await titles()).not.toContain('Lue');
    await as(ola).delete(`/api/gifts/wishlist-shares/${link.uuid}`).expect(200);
  });
});

describe('contracts', () => {
  it('the lists and details match shared/contracts', async () => {
    const product = await newProduct({ name: 'Kontraktbok', default_price: 199 });
    await as(ola).post(`/api/gifts/products/${product}/links`).send({ url: 'https://b.example' }).expect(201);
    const e = await newEvent({
      name: 'Kontraktjul',
      event_type: 'christmas',
      event_date: '2032-12-24',
      honoree_contact_uuids: [aud]
    });
    await newGift({ product_uuid: product, event_uuid: e, recipient_uuids: [aud], giver_company_uuids: [company] });
    const list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: aud, name: 'Kontrakt' })).body.uuid;
    await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Bok', product_uuid: product }).expect(201);
    // Someone with only this list, so the link's page shows the wish.
    const vera = (await as(ola).post('/api/contacts').send({ first_name: 'Vera' }).expect(201)).body.contact
      .uuid as string;
    const veraList = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: vera, name: 'Vera' })).body
      .uuid as string;
    await as(ola).post(`/api/gifts/wishlists/${veraList}/items`).send({ title: 'Bok', product_uuid: product }).expect(201);
    const share = (await as(ola).post('/api/gifts/wishlist-shares').send({ contact_uuids: [aud, vera] }).expect(201))
      .body as { token: string };

    const get = async (path: string) => (await as(ola).get(path).expect(200)).body;
    GiftProductList.extend({ products: GiftProduct.strict().array() }).strict().parse(await get('/api/gifts/products'));
    GiftProductDetail.strict().parse(await get(`/api/gifts/products/${product}`));
    GiftEventList.extend({ events: GiftEventSummary.strict().array() }).strict().parse(await get('/api/gifts/events'));
    GiftEventDetail.strict().parse(await get(`/api/gifts/events/${e}`));
    GiftOrderList.extend({ orders: GiftOrder.strict().array() })
      .strict()
      .parse(await get('/api/gifts/orders?limit=1000'));
    WishlistList.extend({ wishlists: Wishlist.strict().array() }).strict().parse(await get('/api/gifts/wishlists'));
    WishlistDetail.extend({ items: WishlistItem.strict().array() })
      .strict()
      .parse(await get(`/api/gifts/wishlists/${list}`));
    WishlistShareList.strict().parse(await get('/api/gifts/wishlist-shares'));
    // The shared link's page, without a login (v2's routes/(public)/w).
    const pub = PublicWishlist.extend({
      people: PublicWishPerson.extend({ items: PublicWish.strict().array() }).strict().array()
    })
      .strict()
      .parse((await request(app).get(`/api/public/wishlists/${share.token}`).expect(200)).body);
    expect(pub.people.flatMap((p) => p.items)).toContainEqual(
      expect.objectContaining({ title: 'Bok', price: '199.00' })
    );
    const created = await as(ola).post('/api/gifts/products').send({ name: 'Ny' }).expect(201);
    GiftProductCreated.extend({ product: GiftProductCreated.shape.product.strict() }).strict().parse(created.body);
    // The family, for «fra dere» in v2's gift forms.
    FamilyMembers.extend({ members: FamilyMember.strict().array() }).strict().parse(await get('/api/auth/household'));
  });

  it('a value the database does not know is a 400 with the field, not a 500', async () => {
    const res = await as(ola).post('/api/gifts/orders').send({ title: 'X', status: 'lost' }).expect(400);
    expect(res.body).toMatchObject({ code: 'validation', fields: { status: expect.any(String) } });
    await as(ola).post('/api/gifts/events').send({ name: 'X', event_type: 'party' }).expect(400);
    await as(ola).post('/api/gifts/orders').send({ title: 'X', price: 'mye' }).expect(400);
  });
});

describe('bus events', () => {
  it('each write sends one typed event, never also v1.changed', async () => {
    let product = '';
    expect(await eventsOf(async () => (product = await newProduct({ name: 'Hendelse' })))).toEqual([
      { type: 'gift.product.changed', uuid: product }
    ]);

    let e = '';
    expect(await eventsOf(async () => (e = await newEvent({ name: 'Hendelsesjul', event_type: 'christmas' })))).toEqual(
      [{ type: 'gift.event.changed', uuid: e }]
    );

    let gift = '';
    expect(await eventsOf(async () => (gift = await newGift({ title: 'Bok', recipient_uuids: [jonas] })))).toEqual([
      { type: 'gift.order.changed', uuids: [gift], contacts: [jonas] }
    ]);

    // Moving the gift to someone else refreshes both their pages.
    const moved = await eventsOf(() =>
      as(ola).put(`/api/gifts/orders/${gift}`).send({ recipient_uuids: [aud] }).expect(200)
    );
    expect(moved).toEqual([
      { type: 'gift.order.changed', uuids: [gift], contacts: expect.arrayContaining([jonas, aud]) }
    ]);

    expect(
      await eventsOf(() => as(ola).patch(`/api/gifts/orders/${gift}/status`).send({ status: 'given' }).expect(200))
    ).toEqual([{ type: 'gift.order.changed', uuids: [gift], contacts: [aud] }]);

    let list = '';
    const listed = await eventsOf(async () => {
      list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: jonas, name: 'Hendelser' }).expect(201))
        .body.uuid;
      await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Ski' }).expect(201);
    });
    expect(listed).toEqual([
      { type: 'gift.wishlist.changed', uuid: list, contact: jonas },
      { type: 'gift.wishlist.changed', uuid: list, contact: jonas }
    ]);

    let share = '';
    const shared = await eventsOf(async () => {
      share = (await as(ola).post('/api/gifts/wishlist-shares').send({ contact_uuids: [jonas] }).expect(201)).body.uuid;
    });
    expect(shared).toEqual([{ type: 'gift.share.changed', uuid: share }]);

    expect(await eventsOf(() => as(ola).delete(`/api/gifts/orders/${gift}`).expect(200))).toEqual([
      { type: 'gift.order.changed', uuids: [gift], contacts: [aud] }
    ]);
  });

  it('a request that fails sends nothing', async () => {
    expect(await eventsOf(() => as(ola).post('/api/gifts/orders').send({}).expect(400))).toEqual([]);
    expect(await eventsOf(() => as(ola).delete('/api/gifts/events/nope').expect(404))).toEqual([]);
  });
});

describe('rules the move added', () => {
  it('a gift someone cannot see, they cannot change either', async () => {
    const idea = await newGift({ title: 'Olas idé', recipient_uuids: [aud] });
    await as(kari).put(`/api/gifts/orders/${idea}`).send({ title: 'Kapret' }).expect(404);
    await as(kari).patch(`/api/gifts/orders/${idea}/status`).send({ status: 'given' }).expect(404);
    await as(kari).delete(`/api/gifts/orders/${idea}`).expect(404);
    const surprise = await newGift({ title: 'Til Kari', recipient_uuids: [kari.contactUuid], visibility: 'shared' });
    await as(kari).delete(`/api/gifts/orders/${surprise}`).expect(404);
    const [order] = (await ordersFor(`contact_uuid=${aud}&limit=1000`)).filter((o) => o.uuid === idea);
    expect(order).toMatchObject({ title: 'Olas idé', status: 'idea' });
  });

  it('an idea chosen from a wish points back to it; deleting the idea frees the wish', async () => {
    const list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: aud, name: 'Valg' }).expect(201)).body
      .uuid;
    const wish = (await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Termos' }).expect(201)).body
      .id;
    await as(ola).post('/api/gifts/orders').send({ title: 'Termos', wishlist_item_id: 999999999 }).expect(404);
    const idea = await newGift({ title: 'Termos', recipient_uuids: [aud], wishlist_item_id: wish });
    const chosen = async () =>
      (
        (await db('gift_wishlist_items').where({ id: wish }).first('fulfilled_by_order_id')) as {
          fulfilled_by_order_id: number | null;
        }
      ).fulfilled_by_order_id;
    const { id } = (await db('gift_orders').where({ uuid: idea }).first('id')) as { id: number };
    expect(await chosen()).toBe(id);
    await as(ola).delete(`/api/gifts/orders/${idea}`).expect(200);
    expect(await chosen()).toBeNull();
  });

  it('a shop link on a product in another family is left alone', async () => {
    const other = (await createFamily(['Per'])).members[0] as Member;
    const theirs = (await as(other).post('/api/gifts/products').send({ name: 'Deres' }).expect(201)).body.product.uuid;
    const { id } = (
      await as(other).post(`/api/gifts/products/${theirs}/links`).send({ url: 'https://x.example' }).expect(201)
    ).body;
    await as(ola).delete(`/api/gifts/products/links/${id}`).expect(200);
    expect((await as(other).get(`/api/gifts/products/${theirs}/links`).expect(200)).body.links).toHaveLength(1);
  });
});

// v2 shares new gifts with the family (GiftSheet, «Velg» on a wish), so the surprise rule in
// domain/gifts/access.ts is what keeps a present for Kari from Kari, on every page v2 shows.
describe('a shared gift stays a surprise for its recipient', () => {
  it('Kari does not see Ola’s present for her in the plan, her history, the occasion or Snart until it is given', async () => {
    const christmas = await newEvent({ name: 'Jul 2031', event_type: 'christmas', event_date: '2031-12-24' });
    const present = await newGift({
      title: 'Armbånd',
      event_uuid: christmas,
      recipient_uuids: [kari.contactUuid],
      giver_uuids: [ola.contactUuid],
      visibility: 'shared',
      status: 'purchased'
    });
    const forJonas = await newGift({
      title: 'Lego',
      event_uuid: christmas,
      recipient_uuids: [jonas],
      giver_uuids: [ola.contactUuid, kari.contactUuid],
      visibility: 'shared'
    });

    const plan = async (who: Member) =>
      (
        (await as(who).get(`/api/gifts/planning?event=${christmas}`).expect(200)).body as {
          people: { gifts: { uuid: string }[] }[];
        }
      ).people.flatMap((p) => p.gifts.map((g) => g.uuid));
    const history = async (who: Member) => {
      const body = (await as(who).get(`/api/gifts/history/${kari.contactUuid}`).expect(200)).body as {
        planned: { uuid: string }[];
        received: { gifts: { uuid: string }[] }[];
      };
      return [...body.planned, ...body.received.flatMap((g) => g.gifts)].map((g) => g.uuid);
    };
    const occasion = async (who: Member) =>
      ((await as(who).get(`/api/gifts/events/${christmas}`).expect(200)).body.gifts as { uuid: string }[]).map(
        (g) => g.uuid
      );
    const soon = async (who: Member) =>
      (
        (await as(who).get('/api/calendar/upcoming?from=2031-12-01&days=30').expect(200)).body.items as {
          kind: string;
          gifts?: { ready: number; total: number };
        }[]
      ).find((i) => i.kind === 'gift_event')?.gifts;

    // Ola, who gives it, sees it everywhere; Kari sees the shared idea for Jonas, not her present.
    expect(await plan(ola)).toEqual(expect.arrayContaining([present, forJonas]));
    expect(await plan(kari)).toEqual([forJonas]);
    expect(await history(ola)).toContain(present);
    expect(await history(kari)).not.toContain(present);
    expect(await occasion(ola)).toEqual(expect.arrayContaining([present, forJonas]));
    expect(await occasion(kari)).toEqual([forJonas]);
    expect(await soon(ola)).toEqual({ ready: 1, total: 2 });
    expect(await soon(kari)).toEqual({ ready: 0, total: 1 });

    // Given before the day, it is still a secret: the occasion decides, not the status.
    await as(ola).patch(`/api/gifts/orders/${present}/status`).send({ status: 'given' }).expect(200);
    expect(await plan(kari)).toEqual([forJonas]);
    expect(await history(kari)).not.toContain(present);
    expect(await soon(kari)).toEqual({ ready: 0, total: 1 });

    // From the day after the occasion, it is history the whole family sees.
    await as(ola).put(`/api/gifts/events/${christmas}`).send({ event_date: '2020-12-24' }).expect(200);
    expect(await plan(kari)).toEqual(expect.arrayContaining([present, forJonas]));
    expect(await history(kari)).toContain(present);
    expect(await occasion(kari)).toEqual(expect.arrayContaining([present, forJonas]));
  });
});
