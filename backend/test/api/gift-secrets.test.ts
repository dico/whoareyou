// The surprise rule (domain/gifts/access.ts, docs/security-access.md «Gifts are secret from their
// recipients»): Ola plans presents for Kari, who has her own login. Until the day after the
// occasion, Kari finds them nowhere: not in v1's routes, the plan, her history, her person
// page, products, her wishlist, Hjem, search or her export. Ola sees everything. Then the
// date passes and the presents are hers to see. Admins are not exempt: Ola is admin, and a
// present from Kari to Ola is hidden from him. What she got («Fått») is never a secret, and
// a wish marked as bought by hand she may see on her own list when she asks (?bought=1).
import AdmZip from 'adm-zip';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member; // admin, the parent
let kari: Member; // member, the child with a login
let jonas: string;
let christmas: string;
let birthday: string;
let product: string;
let list: string;
const gifts: Record<string, string> = {};
const wishes: Record<string, number> = {};
let row: string;

/** Words that must not be in anything Kari is sent before the day. */
const SECRETS = [
  'Rosa sykkel',
  'Valgt fra ønskelisten',
  'Trampoline',
  'Felles: trampoline',
  'Bursdagsoverraskelse',
  'Familiespill',
  'Løs overraskelse',
  '4321.00'
];

async function gift(body: object, who = ola): Promise<string> {
  return (await as(who).post('/api/gifts/orders').send(body).expect(201)).body.uuid as string;
}

async function event(body: object): Promise<string> {
  return (await as(ola).post('/api/gifts/events').send(body).expect(201)).body.uuid as string;
}

/** Every read path a member has to gifts, as Kari or Ola sees them. */
function readPaths() {
  return [
    '/api/gifts/orders?limit=1000',
    `/api/gifts/orders?contact_uuid=${kari.contactUuid}&limit=1000`,
    '/api/gifts/events',
    `/api/gifts/events/${christmas}`,
    `/api/gifts/events/${birthday}`,
    '/api/gifts/products?limit=200',
    '/api/gifts/products?search=Rosa',
    '/api/gifts/planning',
    `/api/gifts/planning?event=${christmas}`,
    `/api/gifts/planning?event=${birthday}`,
    `/api/gifts/history/${kari.contactUuid}`,
    `/api/contacts/${kari.contactUuid}/profile`,
    '/api/calendar/upcoming?from=2031-12-01&days=60&scope=all',
    `/api/gifts/wishlists/${list}`,
    '/api/contacts/search/global?q=Rosa'
  ];
}

async function everything(who: Member): Promise<string> {
  const bodies: string[] = [];
  for (const path of readPaths()) bodies.push(JSON.stringify((await as(who).get(path).expect(200)).body));
  return bodies.join('\n');
}

const orderUuids = async (who: Member, query = 'limit=1000') =>
  ((await as(who).get(`/api/gifts/orders?${query}`).expect(200)).body.orders as { uuid: string }[]).map((o) => o.uuid);

const giftCount = async (who: Member, uuid: string) =>
  ((await as(who).get('/api/gifts/events').expect(200)).body.events as { uuid: string; gift_count: number }[]).find(
    (e) => e.uuid === uuid
  )?.gift_count;

const wishItems = async (who: Member) =>
  (await as(who).get(`/api/gifts/wishlists/${list}`).expect(200)).body.items as {
    id: number;
    title: string;
    is_fulfilled: boolean | number;
  }[];

const fulfilled = async (who: Member, id: number) => Boolean((await wishItems(who)).find((w) => w.id === id)?.is_fulfilled);

async function exported(who: Member, query = '') {
  const res = await request(app)
    .get(`/api/export/data${query}`)
    .set('Authorization', `Bearer ${who.token}`)
    .responseType('blob')
    .expect(200);
  const zip = new AdmZip(res.body as Buffer);
  return zip
    .getEntries()
    .filter((e) => e.entryName.endsWith('.json'))
    .map((e) => e.getData().toString('utf8'))
    .join('\n');
}

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  jonas = (await as(ola).post('/api/contacts').send({ first_name: 'Jonas', last_name: 'Nordby' }).expect(201)).body
    .contact.uuid;
  christmas = await event({ name: 'Jul 2031', event_type: 'christmas', event_date: '2031-12-24' });
  birthday = await event({
    name: 'Kari fyller år',
    event_type: 'birthday',
    event_date: '2031-12-30',
    honoree_contact_uuids: [kari.contactUuid]
  });
  product = (await as(ola).post('/api/gifts/products').send({ name: 'Rosa sykkel', default_price: 4321 }).expect(201))
    .body.product.uuid;

  // A present for Kari, with a product only it uses.
  gifts.bike = await gift({
    title: 'Rosa sykkel',
    product_uuid: product,
    event_uuid: christmas,
    recipient_uuids: [kari.contactUuid],
    giver_uuids: [ola.contactUuid],
    status: 'purchased',
    price: 4321,
    visibility: 'shared'
  });

  // Kari's own wishlist: one wish Ola picks, one he marks as got, one she marks herself.
  list = (await as(kari).post('/api/gifts/wishlists').send({ contact_uuid: kari.contactUuid, name: 'Mine ønsker' }).expect(201))
    .body.uuid;
  for (const title of ['Ønskebok', 'Hodetelefoner', 'Skøyter']) {
    wishes[title] = (await as(kari).post(`/api/gifts/wishlists/${list}/items`).send({ title }).expect(201)).body.id;
  }
  gifts.fromWish = await gift({
    title: 'Valgt fra ønskelisten',
    event_uuid: christmas,
    recipient_uuids: [kari.contactUuid],
    wishlist_item_id: wishes['Ønskebok'],
    visibility: 'shared'
  });
  await as(ola).put(`/api/gifts/wishlists/${list}/items/${wishes.Hodetelefoner}`).send({ is_fulfilled: true }).expect(200);
  await as(kari).put(`/api/gifts/wishlists/${list}/items/${wishes['Skøyter']}`).send({ is_fulfilled: true }).expect(200);

  // A combined recipient (Kari and Jonas), with a gift that points only at the row.
  row = (
    await as(ola)
      .post(`/api/gifts/events/${christmas}/recipients`)
      .send({ recipients: [{ label: 'Barna', contact_uuids: [kari.contactUuid, jonas], budget: 1500, comment: 'Felles: trampoline' }] })
      .expect(201)
  ).body.uuids[0];
  gifts.shared = await gift({ title: 'Trampoline', event_uuid: christmas, plan_recipient_uuid: row, visibility: 'shared' });

  // Kari is the honoree: a gift on her birthday with no recipient on it.
  gifts.honoree = await gift({ title: 'Bursdagsoverraskelse', event_uuid: birthday, visibility: 'shared' });

  // A group Kari is in.
  const group = (await as(ola).post('/api/companies').send({ name: 'Barna i huset' }).expect(201)).body.company.uuid;
  const ids = async (table: string, uuid: string) => ((await db(table).where({ uuid }).first('id')) as { id: number }).id;
  await db('contact_companies').insert({
    contact_id: await ids('contacts', kari.contactUuid),
    company_id: await ids('companies', group),
    tenant_id: family.tenantId
  });
  gifts.group = await gift({ title: 'Familiespill', event_uuid: christmas, recipient_company_uuids: [group], visibility: 'shared' });

  // No occasion: a secret until it is given.
  gifts.loose = await gift({ title: 'Løs overraskelse', recipient_uuids: [kari.contactUuid], status: 'purchased', visibility: 'shared' });

  // Kari's present for her father, the admin.
  gifts.forOla = await gift(
    { title: 'Til pappa', event_uuid: christmas, recipient_uuids: [ola.contactUuid], visibility: 'shared', status: 'purchased' },
    kari
  );
});

afterAll(async () => {
  await db.destroy();
});

describe('before the day', () => {
  it('Kari finds none of her presents on any read path', async () => {
    const seen = await everything(kari);
    for (const secret of SECRETS) expect(seen, secret).not.toContain(secret);
    for (const uuid of [gifts.bike, gifts.fromWish, gifts.shared, gifts.honoree, gifts.group, gifts.loose]) {
      expect(seen).not.toContain(uuid);
    }
    // Her own present for Ola is hers to see.
    expect(seen).toContain('Til pappa');
  });

  it('Ola sees every present for Kari, but not Kari’s for him, admin or not', async () => {
    const seen = await everything(ola);
    for (const secret of SECRETS) expect(seen, secret).toContain(secret);
    expect(seen).not.toContain('Til pappa');
    expect(await orderUuids(ola)).toEqual(expect.arrayContaining([gifts.bike, gifts.fromWish, gifts.shared, gifts.group, gifts.loose]));
  });

  it('occasion totals count only what each of them may see', async () => {
    expect(await giftCount(ola, christmas)).toBe(4);
    expect(await giftCount(kari, christmas)).toBe(1);
    expect(await giftCount(kari, birthday)).toBe(0);
    const plan = (await as(kari).get(`/api/gifts/planning?event=${christmas}`).expect(200)).body;
    expect(plan.money).toEqual({ budget: 0, spent: 0, planned: 0 });
    expect(plan.recipients.map((r: { uuid: string | null }) => r.uuid)).not.toContain(row);
  });

  it('the product only her present uses is not there for her', async () => {
    await as(kari).get(`/api/gifts/products/${product}`).expect(404);
    await as(kari).get(`/api/gifts/products/${product}/links`).expect(404);
    await as(kari).put(`/api/gifts/products/${product}`).send({ name: 'Kapret' }).expect(404);
    const detail = (await as(ola).get(`/api/gifts/products/${product}`).expect(200)).body;
    expect(detail.orders.map((o: { uuid: string }) => o.uuid)).toEqual([gifts.bike]);
  });

  it('her wishes are open to her, but not to Ola; she cannot undo his mark', async () => {
    expect(await fulfilled(kari, wishes.Hodetelefoner as number)).toBe(false);
    expect(await fulfilled(ola, wishes.Hodetelefoner as number)).toBe(true);
    // Her own mark she sees.
    expect(await fulfilled(kari, wishes['Skøyter'] as number)).toBe(true);
    // Unmarking a mark she is not shown changes nothing.
    await as(kari).put(`/api/gifts/wishlists/${list}/items/${wishes.Hodetelefoner}`).send({ is_fulfilled: false }).expect(200);
    expect(await fulfilled(ola, wishes.Hodetelefoner as number)).toBe(true);
    const history = (await as(kari).get(`/api/gifts/history/${kari.contactUuid}`).expect(200)).body;
    const open = history.wishes.map((w: { title: string; chosen: string | null }) => [w.title, w.chosen]);
    expect(open).toEqual(expect.arrayContaining([['Ønskebok', null], ['Hodetelefoner', null]]));
    expect(history.insight.open_wishes).toBe(2);
    const forOla = (await as(ola).get(`/api/gifts/history/${kari.contactUuid}`).expect(200)).body;
    expect(forOla.wishes.find((w: { title: string }) => w.title === 'Ønskebok').chosen).toBe(gifts.fromWish);
  });

  it('she cannot change, delete or find her presents or her row by their uuids', async () => {
    await as(kari).put(`/api/gifts/orders/${gifts.bike}`).send({ title: 'x' }).expect(404);
    await as(kari).patch(`/api/gifts/orders/${gifts.bike}/status`).send({ status: 'given' }).expect(404);
    await as(kari).delete(`/api/gifts/orders/${gifts.bike}`).expect(404);
    await as(kari).put(`/api/gifts/recipients/${row}`).send({ budget: 1 }).expect(404);
    await as(kari).delete(`/api/gifts/recipients/${row}`).expect(404);
    await as(ola).put(`/api/gifts/orders/${gifts.forOla}`).send({ title: 'x' }).expect(404);
  });

  it('her export leaves her presents out; Ola’s has them', async () => {
    // Export is for admins only: Kari exports as an admin, who is not exempt from the secret
    await db('users').where({ id: kari.id }).update({ role: 'admin' });
    let hers: string;
    try {
      hers = await exported(kari);
    } finally {
      await db('users').where({ id: kari.id }).update({ role: 'member' });
    }
    for (const secret of SECRETS) expect(hers, secret).not.toContain(secret);
    expect(hers).toContain('Til pappa');
    const his = await exported(ola, '?skip_encryption=true');
    expect(his).toContain('Rosa sykkel');
    expect(his).not.toContain('Til pappa');
  });

  it('a present with no occasion is hers to see once it is given', async () => {
    expect(await orderUuids(kari)).not.toContain(gifts.loose);
    await as(ola).patch(`/api/gifts/orders/${gifts.loose}/status`).send({ status: 'given' }).expect(200);
    expect(await orderUuids(kari)).toContain(gifts.loose);
  });

  it('what she got («Fått») is never a secret: it is written down once received', async () => {
    const got = (
      await as(ola)
        .post(`/api/gifts/events/${christmas}/received`)
        .send({ titles: ['Ullgenser fra mormor'], recipient_uuids: [kari.contactUuid], giver_text: 'Mormor' })
        .expect(201)
    ).body.uuids[0] as string;
    expect(await orderUuids(kari)).toContain(got);
    const plan = (await as(kari).get(`/api/gifts/planning?event=${christmas}`).expect(200)).body;
    expect(plan.received.map((g: { uuid: string }) => g.uuid)).toContain(got);
    const history = (await as(kari).get(`/api/gifts/history/${kari.contactUuid}`).expect(200)).body;
    expect(JSON.stringify(history)).toContain('Ullgenser fra mormor');
    // The presents for her stay hidden all the same.
    expect(await orderUuids(kari)).not.toContain(gifts.bike);
  });

  it('she may ask to see what others marked as bought by hand; a chosen gift still waits', async () => {
    const bought = (await as(kari).get(`/api/gifts/wishlists/${list}?bought=1`).expect(200)).body.items as {
      id: number;
      is_fulfilled: boolean | number;
      bought_by_other?: boolean;
    }[];
    const one = (id: number) => bought.find((w) => w.id === id);
    expect(one(wishes.Hodetelefoner as number)).toMatchObject({ bought_by_other: true });
    expect(Boolean(one(wishes.Hodetelefoner as number)?.is_fulfilled)).toBe(true);
    expect(Boolean(one(wishes['Ønskebok'] as number)?.is_fulfilled)).toBe(false);
    expect(JSON.stringify(bought)).not.toContain(gifts.fromWish);
    // Without asking, it looks open; and she still cannot undo his mark.
    expect(await fulfilled(kari, wishes.Hodetelefoner as number)).toBe(false);
    await as(kari).put(`/api/gifts/wishlists/${list}/items/${wishes.Hodetelefoner}`).send({ is_fulfilled: false }).expect(200);
    expect(await fulfilled(ola, wishes.Hodetelefoner as number)).toBe(true);
  });

  it('marking a wish as got herself makes the mark hers, and it shows; the gift stays hidden', async () => {
    const wish = async (title: string) =>
      (await as(kari).post(`/api/gifts/wishlists/${list}/items`).send({ title }).expect(201)).body.id as number;
    const gloves = await wish('Votter');
    const scarf = await wish('Skjerf');
    await as(ola).put(`/api/gifts/wishlists/${list}/items/${gloves}`).send({ is_fulfilled: true }).expect(200);
    const chosen = await gift({
      title: 'Skjerf fra ønskelisten',
      event_uuid: christmas,
      recipient_uuids: [kari.contactUuid],
      wishlist_item_id: scarf,
      visibility: 'shared'
    });
    for (const id of [gloves, scarf]) {
      expect(await fulfilled(kari, id)).toBe(false);
      await as(kari).put(`/api/gifts/wishlists/${list}/items/${id}`).send({ is_fulfilled: true }).expect(200);
      expect(await fulfilled(kari, id)).toBe(true);
      expect(await fulfilled(ola, id)).toBe(true);
    }
    expect(await orderUuids(kari)).not.toContain(chosen);
  });
});

describe('from the day after', () => {
  it('Kari sees her presents, the product, her row and the chosen wish; Ola sees his', async () => {
    await as(ola).put(`/api/gifts/events/${christmas}`).send({ event_date: '2020-12-24' }).expect(200);
    await as(ola).put(`/api/gifts/events/${birthday}`).send({ event_date: '2020-12-30' }).expect(200);

    expect(await orderUuids(kari)).toEqual(
      expect.arrayContaining([gifts.bike, gifts.fromWish, gifts.shared, gifts.honoree, gifts.group])
    );
    expect(await orderUuids(ola)).toContain(gifts.forOla);
    await as(kari).get(`/api/gifts/products/${product}`).expect(200);

    const plan = (await as(kari).get(`/api/gifts/planning?event=${christmas}`).expect(200)).body;
    const barna = plan.recipients.find((r: { uuid: string | null }) => r.uuid === row);
    expect(barna).toMatchObject({
      comment: 'Felles: trampoline',
      gifts: expect.arrayContaining([expect.objectContaining({ uuid: gifts.shared })])
    });
    expect(JSON.stringify(plan)).toContain('Rosa sykkel');

    const history = (await as(kari).get(`/api/gifts/history/${kari.contactUuid}`).expect(200)).body;
    expect(history.wishes.find((w: { title: string }) => w.title === 'Ønskebok').chosen).toBe(gifts.fromWish);
    expect(JSON.stringify(history)).toContain('Rosa sykkel');
    // A mark someone else made by hand has no gift and no day: it stays hers to make.
    expect(await fulfilled(kari, wishes.Hodetelefoner as number)).toBe(false);
  });
});
