// v2's gift plan (draft 03c): the recipients on an occasion's list with a budget each,
// every gift on a row counting, «Brukt» from «Bestilt», shared ideas, the surprise for a family
// member on the list, «Fått» written fast (a giver typed, matched or linked later, and a
// photo), and merging two products. v1's routes keep answering for the same rows.
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EarlierRecipients, GiftOrderList, GiftPlanning, PlanRecipient, RecipientsCreated } from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

// A Christmas still to come and one that has been, whatever day the tests run: after the day a
// surprise is no secret, and nothing is planned for it any more.
const year = new Date().getFullYear();
const christmasHasBeen = (y: number) => new Date() >= new Date(y, 11, 25);
const comingYear = new Date() < new Date(year, 11, 24) ? year : year + 1;
const CHRISTMAS = `${comingYear}-12-24`;
const LAST_CHRISTMAS = `${christmasHasBeen(year) ? year : year - 1}-12-24`;

let ola: Member;
let kari: Member;
const people: Record<string, string> = {};
let event: string;
let lastYear: string;
let teachers: string;

async function contact(first_name: string, last_name = 'Nordby'): Promise<string> {
  return (await as(ola).post('/api/contacts').send({ first_name, last_name }).expect(201)).body.contact.uuid as string;
}

async function gift(body: object, who = ola): Promise<string> {
  return (await as(who).post('/api/gifts/orders').send(body).expect(201)).body.uuid as string;
}

async function plan(who = ola, query = `?event=${event}`) {
  return GiftPlanning.parse((await as(who).get(`/api/gifts/planning${query}`).expect(200)).body);
}

async function recipient(name: string, who = ola) {
  const found = (await plan(who)).recipients.find((r) =>
    r.label === name || r.members.some((m) => m.type === 'contact' && m.first_name === name)
  );
  return found ? PlanRecipient.parse(found) : undefined;
}

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
  for (const name of ['Aud', 'Leif', 'Jonas', 'Randi', 'Tor']) people[name] = await contact(name);
  teachers = (await as(ola).post('/api/companies').send({ name: 'Lærerne i 3B' }).expect(201)).body.company.uuid;
  const newEvent = async (body: object) => (await as(ola).post('/api/gifts/events').send(body).expect(201)).body.uuid as string;
  lastYear = await newEvent({ name: 'Jul i fjor', event_type: 'christmas', event_date: LAST_CHRISTMAS });
  event = await newEvent({ name: 'Jul i år', event_type: 'christmas', event_date: CHRISTMAS, budget: 2000 });
  // Last year: a gift to Aud and Leif, and one from them.
  await gift({ title: 'Vinglass', event_uuid: lastYear, recipient_uuids: [people.Aud, people.Leif], status: 'given', price: 400 });
  await gift({
    title: 'Ullpledd',
    event_uuid: lastYear,
    order_type: 'incoming',
    status: 'given',
    giver_uuids: [people.Aud, people.Leif],
    recipient_uuids: [ola.contactUuid]
  });
});

afterAll(async () => {
  await db.destroy();
});

describe('recipients', () => {
  it('a couple is one recipient, a group or a name another, each with a budget', async () => {
    const res = await as(ola)
      .post(`/api/gifts/events/${event}/recipients`)
      .send({
        recipients: [
          { contact_uuids: [people.Aud, people.Leif], budget: 800, comment: 'Teater?' },
          { company_uuids: [teachers], budget: 150 },
          { label: 'Naboen', budget: '' }
        ]
      })
      .expect(201);
    expect(RecipientsCreated.parse(res.body).uuids).toHaveLength(3);
    const list = (await plan()).recipients;
    expect(list.map((r) => r.members.length)).toEqual([2, 1, 0]);
    expect(list[0]).toMatchObject({ budget: '800.00', comment: 'Teater?', status: 'none', spent: 0, label: null });
    expect(list[1]?.members[0]).toMatchObject({ type: 'company', name: 'Lærerne i 3B' });
    expect(list[2]).toMatchObject({ label: 'Naboen', budget: null });
    // Last year's gifts both ways, for «Tidligere år».
    expect(list[0]?.past).toEqual([
      {
        name: 'Jul i fjor',
        date: LAST_CHRISTMAS,
        gave: [{ title: 'Vinglass', price: '400.00', product_uuid: expect.any(String), amount: false }],
        got: [{ title: 'Ullpledd', price: null, to: ['Ola'], product_uuid: expect.any(String), amount: false }]
      }
    ]);
  });

  it('needs someone or a name, and changes only what is sent', async () => {
    await as(ola).post(`/api/gifts/events/${event}/recipients`).send({ recipients: [{ budget: 100 }] }).expect(400);
    const aud = await recipient('Aud');
    await as(ola).put(`/api/gifts/recipients/${aud?.uuid}`).send({ budget: 900 }).expect(200);
    expect(await recipient('Aud')).toMatchObject({ budget: '900.00', comment: 'Teater?' });
    await as(ola).put('/api/gifts/recipients/nope').send({ budget: 1 }).expect(404);
  });

  it('every gift on a row counts; «Brukt» from «Bestilt», «Skal kjøpes» is planned, an idea neither', async () => {
    const aud = await recipient('Aud');
    const base = { event_uuid: event, plan_recipient_uuid: aud?.uuid, recipient_uuids: [people.Aud, people.Leif], visibility: 'shared' };
    const book = await gift({ ...base, title: 'Kokebok', price: 399 });
    const tickets = await gift({ ...base, title: 'Teaterbilletter', price: 900 });
    expect(await recipient('Aud')).toMatchObject({ status: 'idea', spent: 0, planned: 0 });
    await as(ola).patch(`/api/gifts/orders/${book}/status`).send({ status: 'planned' }).expect(200);
    expect(await recipient('Aud')).toMatchObject({ status: 'idea', spent: 0, planned: 399 });

    // Two gifts: the status is the one furthest behind. Oldest first.
    await as(ola).patch(`/api/gifts/orders/${tickets}/status`).send({ status: 'reserved' }).expect(200);
    const now = await recipient('Aud');
    expect(now).toMatchObject({ status: 'planned', spent: 900, planned: 399 });
    expect(now?.gifts.map((g) => g.title)).toEqual(['Kokebok', 'Teaterbilletter']);
    await as(ola).patch(`/api/gifts/orders/${book}/status`).send({ status: 'reserved' }).expect(200);
    expect(await recipient('Aud')).toMatchObject({ status: 'reserved', spent: 1299, planned: 0 });
    // Back to «Idé»: in neither.
    await as(ola).put(`/api/gifts/orders/${book}`).send({ status: 'idea' }).expect(200);
    expect((await plan()).money).toEqual({ budget: 1050, spent: 900, planned: 0 });
  });

  it('an unpicked idea from before (is_chosen false) counts as a gift on its row', async () => {
    const aud = await recipient('Aud');
    const old = await gift({
      event_uuid: event,
      plan_recipient_uuid: aud?.uuid,
      recipient_uuids: [people.Aud, people.Leif],
      visibility: 'shared',
      title: 'Skrujern',
      price: 150,
      is_chosen: false
    });
    const row = await recipient('Aud');
    expect(row?.gifts.map((g) => g.uuid)).toContain(old);
    expect(row).toMatchObject({ status: 'idea', planned: 0 });
    expect((await plan()).shared_ideas.map((g) => g.uuid)).not.toContain(old);
    await as(ola).delete(`/api/gifts/orders/${old}`).expect(200);
  });

  it('a gift from v1 finds its recipient by its people, or stands for one of its own', async () => {
    const v1 = await gift({ title: 'Fotobok', event_uuid: event, recipient_uuids: [people.Aud, people.Leif], visibility: 'shared' });
    expect((await recipient('Aud'))?.gifts.map((g) => g.uuid)).toContain(v1);
    const jonas = await gift({ title: 'Lego', event_uuid: event, recipient_uuids: [people.Jonas], visibility: 'shared' });
    const them = (await plan()).recipients.find((r) => r.uuid === null);
    expect(them).toMatchObject({ key: expect.stringMatching(/^v:c:/), status: 'idea', gifts: [expect.objectContaining({ uuid: jonas })] });
  });

  it('an idea with no recipient is shared, for anyone', async () => {
    const shared = await gift({ title: 'Smellkyss', event_uuid: event, price: 79, visibility: 'shared' });
    expect((await plan()).shared_ideas.map((g) => g.uuid)).toEqual([shared]);
  });

  it('ideas for no one belong to their occasion and go on to the next of the same kind, on no one’s row', async () => {
    const newEvent = async (body: object) => (await as(ola).post('/api/gifts/events').send(body).expect(201)).body.uuid as string;
    const birthday = (name: string, date: string, who: string) =>
      newEvent({ name, event_type: 'birthday', event_date: date, honoree_contact_uuids: [who] });
    const jonas7 = await birthday('Jonas 7 år', '2025-05-01', people.Jonas);
    const jonas8 = await birthday('Jonas 8 år', '2026-05-01', people.Jonas);
    const randi = await birthday('Randi 50 år', '2026-06-01', people.Randi);
    const ids = async (at: string) => (await plan(ola, `?event=${at}`)).shared_ideas.map((g) => g.uuid);

    // From before ideas had an occasion: at Christmas only.
    const bank = await gift({ title: 'Brettspill', price: 499, visibility: 'shared' });
    // Made at last Christmas: this Christmas too, never at a birthday.
    const christmas = await gift({ title: 'Lommelykt', event_uuid: lastYear, visibility: 'shared' });
    // Made at Jonas's birthday: his next one too, not Randi's.
    const lego = await gift({ title: 'Lego', event_uuid: jonas7, visibility: 'shared' });
    // An old gift whose recipient is gone is not an idea.
    const given = await gift({ title: 'Gitt for lenge siden', event_uuid: lastYear, status: 'given', visibility: 'shared' });

    for (const at of [event, lastYear]) {
      expect(await ids(at)).toEqual(expect.arrayContaining([bank, christmas]));
      expect(await ids(at)).not.toContain(lego);
      expect(await ids(at)).not.toContain(given);
    }
    for (const at of [jonas7, jonas8]) expect(await ids(at)).toEqual([lego]);
    expect(await ids(randi)).toEqual([]);

    const now = await plan();
    expect(now.recipients.flatMap((r) => r.gifts).some((g) => g.uuid === bank || g.uuid === christmas)).toBe(false);
    expect(now.people.flatMap((p) => p.gifts).some((g) => g.uuid === bank)).toBe(false);
    for (const uuid of [bank, christmas, lego, given]) await as(ola).delete(`/api/gifts/orders/${uuid}`).expect(200);
    for (const uuid of [jonas7, jonas8, randi]) await as(ola).delete(`/api/gifts/events/${uuid}`).expect(200);
    expect((await plan()).shared_ideas.map((g) => g.uuid)).not.toContain(bank);
  });

  it('a private idea for no one is its maker’s alone, until it is shared', async () => {
    const mine = await gift({ title: 'Bare for Ola', visibility: 'private' });
    expect((await plan()).shared_ideas.map((g) => g.uuid)).toContain(mine);
    expect((await plan(kari)).shared_ideas.map((g) => g.uuid)).not.toContain(mine);
    await as(ola).put(`/api/gifts/orders/${mine}`).send({ visibility: 'shared' }).expect(200);
    expect((await plan(kari)).shared_ideas.map((g) => g.uuid)).toContain(mine);
    await as(ola).delete(`/api/gifts/orders/${mine}`).expect(200);
  });

  it('a family member on the list does not see it, the others do', async () => {
    await as(kari)
      .post(`/api/gifts/events/${event}/recipients`)
      .send({ recipients: [{ contact_uuids: [ola.contactUuid], budget: 2000 }] })
      .expect(201);
    const forOla = (await plan(kari)).recipients.find((r) => r.members.some((m) => m.uuid === ola.contactUuid));
    expect(forOla).toMatchObject({ hidden_from: 'Ola', budget: '2000.00' });
    await gift({ title: 'Hodetelefoner', event_uuid: event, plan_recipient_uuid: forOla?.uuid, recipient_uuids: [ola.contactUuid], visibility: 'shared' }, kari);
    const seen = (await plan(ola)).recipients;
    expect(seen.some((r) => r.members.some((m) => m.uuid === ola.contactUuid))).toBe(false);
    expect(seen.flatMap((r) => r.gifts).some((g) => g.title === 'Hodetelefoner')).toBe(false);
  });

  it('a child in the household without a login is blurred too', async () => {
    const invited = await as(ola)
      .post('/api/auth/invite')
      .set({ 'X-Forwarded-For': '10.89.0.1' })
      .send({ first_name: 'Lille', last_name: 'Nordby', login_enabled: false })
      .expect(201);
    const household = (await as(ola).get('/api/auth/household').expect(200)).body.members as {
      uuid: string;
      linked_contact_uuid: string;
    }[];
    const lille = household.find((m) => m.uuid === invited.body.member.uuid)!.linked_contact_uuid;
    await as(ola)
      .post(`/api/gifts/events/${event}/recipients`)
      .send({ recipients: [{ contact_uuids: [lille] }] })
      .expect(201);
    const forLille = (await plan(ola)).recipients.find((r) => r.members.some((m) => m.uuid === lille));
    expect(forLille).toMatchObject({ hidden_from: 'Lille' });
  });

  it('off the list with its ideas and gifts, ordered ones too (plans change)', async () => {
    const naboen = await recipient('Naboen');
    const idea = await gift({ title: 'Julekake', event_uuid: event, plan_recipient_uuid: naboen?.uuid, visibility: 'shared' });
    await as(ola).delete(`/api/gifts/recipients/${naboen?.uuid}`).expect(200);
    expect(await recipient('Naboen')).toBeUndefined();
    await as(ola).put(`/api/gifts/orders/${idea}`).send({ title: 'x' }).expect(404);
    // Bought already: it goes with them too.
    await as(ola)
      .post(`/api/gifts/events/${event}/recipients`)
      .send({ recipients: [{ label: 'Lærer', contact_uuids: [await contact('Gunn', 'Lærer')] }] })
      .expect(201);
    const teacher = await recipient('Lærer');
    const bought = await gift({ title: 'Blomster', event_uuid: event, plan_recipient_uuid: teacher?.uuid, status: 'purchased', price: 199, visibility: 'shared' });
    await as(ola).delete(`/api/gifts/recipients/${teacher?.uuid}`).expect(200);
    expect(await recipient('Lærer')).toBeUndefined();
    await as(ola).put(`/api/gifts/orders/${bought}`).send({ title: 'x' }).expect(404);
  });

  it('«Ta med» brings last year’s list when it is empty', async () => {
    const last = await plan(ola, `?event=${lastYear}`);
    expect(last.recipients.map((r) => r.uuid)).toEqual([null]);
    const next = (await plan()).previous;
    expect(next?.uuid).toBe(lastYear);
  });

  it('«Ta med fra tidligere år» lists who got a gift the last three years, also with no occasion', async () => {
    // Bought for Randi this year, registered without an occasion; an idea for Tor never bought.
    await gift({ title: 'Kokebok', recipient_uuids: [people.Randi], status: 'purchased', visibility: 'shared' });
    await gift({ title: 'Sykkel', recipient_uuids: [people.Tor], status: 'idea' });
    const res = await as(ola).get(`/api/gifts/planning/earlier?event=${event}`).expect(200);
    const list = EarlierRecipients.parse(res.body).recipients;
    const names = (r: (typeof list)[number]) => r.members.map((m) => (m.type === 'contact' ? m.first_name : m.name)).sort();
    const of = (...who: string[]) => list.find((r) => names(r).join() === who.join());
    expect(of('Randi')?.gave).toEqual([{ occasion: null, date: expect.any(String), title: 'Kokebok' }]);
    expect(of('Aud', 'Leif')?.gave).toEqual([{ occasion: 'Jul i fjor', date: LAST_CHRISTMAS, title: 'Vinglass' }]);
    expect(of('Tor')).toBeUndefined();
    // Latest first: Randi's this year before Aud and Leif's last Christmas.
    expect(list.indexOf(of('Randi')!)).toBeLessThan(list.indexOf(of('Aud', 'Leif')!));
    await as(ola).get('/api/gifts/planning/earlier?event=nope').expect(404);
  });
});

describe('Fått', () => {
  const received = (body: object, who = ola) => as(who).post(`/api/gifts/events/${event}/received`).send(body);

  it('a giver typed by name is matched; each title is a gift', async () => {
    const res = await received({ giver_text: 'Aud og Leif', titles: ['Sokker', 'Bok'], recipient_uuids: [kari.contactUuid] }).expect(201);
    expect(res.body).toMatchObject({ linked: true, uuids: [expect.any(String), expect.any(String)] });
    const got = (await plan()).received.filter((g) => res.body.uuids.includes(g.uuid));
    expect(got.map((g) => g.title).sort()).toEqual(['Bok', 'Sokker']);
    expect(got[0]).toMatchObject({ status: 'given', order_type: 'incoming', giver_name: 'Aud og Leif', recipients: [expect.objectContaining({ uuid: kari.contactUuid })] });
    expect(got[0]?.givers.map((g) => g.uuid).sort()).toEqual([people.Aud, people.Leif].sort());
  });

  it('an unknown giver is kept as typed, linked later, and found the next time', async () => {
    const res = await received({ giver_text: 'Mormor og morfar', titles: ['Ullgenser'], recipient_uuids: [ola.contactUuid] }).expect(201);
    expect(res.body.linked).toBe(false);
    await as(ola)
      .put(`/api/gifts/events/${event}/givers`)
      .send({ giver_name: 'mormor & morfar', giver_uuids: [people.Randi, people.Tor] })
      .expect(200);
    const linked = (await plan()).received.find((g) => g.uuid === res.body.uuids[0]);
    expect(linked?.givers.map((g) => g.uuid).sort()).toEqual([people.Randi, people.Tor].sort());
    const again = await received({ giver_text: 'Mormor  &  Morfar', titles: ['Votter'], recipient_uuids: [kari.contactUuid] }).expect(201);
    expect(again.body.linked).toBe(true);
    await as(ola).put(`/api/gifts/events/${event}/givers`).send({ giver_name: 'Ingen' }).expect(404);
  });

  it('a photo is enough: an empty title, then the picture', async () => {
    const res = await received({ titles: [''], recipient_uuids: [ola.contactUuid] }).expect(201);
    const uuid = res.body.uuids[0] as string;
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#cc3333' } }).png().toBuffer();
    const saved = await as(ola)
      .post(`/api/gifts/orders/${uuid}/image`)
      .attach('image', png, { filename: 'gave.png', contentType: 'image/png' })
      .expect(200);
    expect(saved.body.image_url).toMatch(new RegExp(`^/uploads/gifts/${uuid}/gift_\\d+\\.webp$`));
    expect((await plan()).received.find((g) => g.uuid === uuid)).toMatchObject({ title: '', image: saved.body.image_url });
    // v1's list still answers, with the new gift in it.
    const v1 = GiftOrderList.parse((await as(ola).get(`/api/gifts/orders?event_uuid=${event}`).expect(200)).body);
    expect(v1.orders.some((o) => o.uuid === uuid)).toBe(true);
  });

  it('«Penger 1000» is the amount product with its amount; «Lego 42100» stays a title', async () => {
    const money = (await as(ola).post('/api/gifts/products').send({ name: 'Penger', is_amount: true }).expect(201)).body
      .product.uuid as string;
    const res = await received({ titles: ['penger 1 000', 'Gavekort sport 500 kr', 'Lego 42100'], recipient_uuids: [kari.contactUuid] }).expect(201);
    const got = (await plan()).received.filter((g) => res.body.uuids.includes(g.uuid));
    const byTitle = new Map(got.map((g) => [g.title, g]));
    expect(byTitle.get('Penger')).toMatchObject({ product_uuid: money, price: '1000.00', amount: true });
    expect(byTitle.get('Gavekort sport')).toMatchObject({ price: '500.00', amount: true });
    expect(byTitle.get('Lego 42100')).toMatchObject({ price: null, amount: false });
    // Each gift has its own amount: the product has no «last price».
    const listed = (await as(ola).get('/api/gifts/products?search=Penger').expect(200)).body.products;
    expect(listed.find((p: { uuid: string }) => p.uuid === money)).toMatchObject({ is_amount: true });
    expect(listed.find((p: { uuid: string }) => p.uuid === money)).not.toHaveProperty('last_price');
    // ?amount=1: only the amounts, offered when «300» is typed
    const amounts = (await as(ola).get('/api/gifts/products?amount=1').expect(200)).body.products as { name: string; is_amount: boolean }[];
    expect(amounts.map((p) => p.name)).toEqual(expect.arrayContaining(['Penger', 'Gavekort sport']));
    expect(amounts.every((p) => p.is_amount)).toBe(true);
    // The most given amount comes first, ahead of the alphabet
    await received({ titles: ['Penger 200'], recipient_uuids: [kari.contactUuid] }).expect(201);
    const ranked = (await as(ola).get('/api/gifts/products?amount=1&limit=1').expect(200)).body.products as { name: string }[];
    expect(ranked.map((p) => p.name)).toEqual(['Penger']);
  });

  it('needs a title list and checks the giver uuids', async () => {
    await received({ titles: [], recipient_uuids: [] }).expect(400);
    await as(ola).post('/api/gifts/events/nope/received').send({ titles: ['x'], recipient_uuids: [] }).expect(404);
  });
});

describe('products', () => {
  it('merging moves the gifts to the other product and deletes this one', async () => {
    const make = async (name: string, extra = {}) =>
      (await as(ola).post('/api/gifts/products').send({ name, ...extra }).expect(201)).body.product.uuid as string;
    const generic = await make('Genser', { image_url: 'https://example.com/genser.jpg' });
    const real = await make('Dale ullgenser');
    const order = await gift({ title: 'Genser', product_uuid: generic, event_uuid: event, visibility: 'shared' });
    await as(ola).post(`/api/gifts/products/${generic}/merge`).send({ into_uuid: generic }).expect(409);
    await as(ola).post(`/api/gifts/products/${generic}/merge`).send({ into_uuid: real }).expect(200);
    await as(ola).get(`/api/gifts/products/${generic}`).expect(404);
    const detail = (await as(ola).get(`/api/gifts/products/${real}`).expect(200)).body;
    expect(detail.product.image_url).toBe('https://example.com/genser.jpg');
    expect(detail.orders.map((o: { uuid: string }) => o.uuid)).toContain(order);
  });
});

describe('what was there before the list', () => {
  it('someone with only a loose idea is on an occasion still to come, not on one that has been', async () => {
    const veronica = await contact('Veronica', 'Berg');
    await gift({ title: 'Sokker', recipient_uuids: [veronica] });
    const now = (await plan()).recipients.find((r) => r.members.some((m) => m.uuid === veronica));
    expect(now).toMatchObject({ uuid: null, status: 'idea' });
    expect(now?.gifts.map((g) => g.title)).toEqual(['Sokker']);
    const then = (await plan(ola, `?event=${lastYear}`)).recipients;
    expect(then.some((r) => r.members.some((m) => m.uuid === veronica))).toBe(false);
  });

  it('an occasion’s honoree is on its list from the start', async () => {
    const birthday = (
      await as(ola)
        .post('/api/gifts/events')
        .send({ name: 'Jonas 11', event_type: 'birthday', event_date: `${comingYear + 1}-03-14`, honoree_contact_uuids: [people.Jonas] })
        .expect(201)
    ).body.uuid as string;
    const list = (await plan(ola, `?event=${birthday}`)).recipients;
    expect(list.map((r) => r.members.map((m) => m.uuid))).toContainEqual([people.Jonas]);
  });
});

describe('the gift note («Gavenotat»)', () => {
  it('is kept apart from the contact note, per person, for every occasion; not for themselves', async () => {
    const aud = people.Aud as string;
    await as(ola).put(`/api/contacts/${aud}`).send({ notes: 'Privat: ringer alltid på søndager' }).expect(200);
    const before = (await recipient('Aud'))?.members.find((m) => m.uuid === aud);
    expect(before?.notes ?? null).toBeNull();

    await as(ola).put('/api/gifts/notes').send({ type: 'contact', uuid: aud, note: 'Str. M, liker te' }).expect(200);
    const row = await recipient('Aud');
    expect(row?.members.find((m) => m.uuid === aud)?.notes).toBe('Str. M, liker te');
    expect(JSON.stringify(row)).not.toContain('søndager');
    // The same note on another occasion, and on the person's gift card.
    const last = (await plan(ola, `?event=${lastYear}`)).recipients.flatMap((r) => r.members).find((m) => m.uuid === aud);
    expect(last?.notes).toBe('Str. M, liker te');
    expect((await as(kari).get(`/api/gifts/history/${aud}`).expect(200)).body.note).toBe('Str. M, liker te');
    // The contact note is untouched.
    expect(JSON.stringify((await as(ola).get(`/api/contacts/${aud}`).expect(200)).body)).toContain('søndager');

    // A group has one too; empty removes it.
    await as(ola).put('/api/gifts/notes').send({ type: 'company', uuid: teachers, note: 'Felles gave fra klassen' }).expect(200);
    await as(ola).put('/api/gifts/notes').send({ type: 'company', uuid: teachers, note: '' }).expect(200);
    expect(
      await db('gift_notes').whereIn('company_id', db('companies').where({ uuid: teachers }).select('id')).count({ n: '*' })
    ).toEqual([{ n: 0 }]);

    // About Kari: Ola writes it, Kari neither reads nor writes her own.
    await as(ola).put('/api/gifts/notes').send({ type: 'contact', uuid: kari.contactUuid, note: 'Ønsker seg ro' }).expect(200);
    expect((await as(ola).get(`/api/gifts/history/${kari.contactUuid}`).expect(200)).body.note).toBe('Ønsker seg ro');
    expect((await as(kari).get(`/api/gifts/history/${kari.contactUuid}`).expect(200)).body.note).toBeNull();
    await as(kari).put('/api/gifts/notes').send({ type: 'contact', uuid: kari.contactUuid, note: 'x' }).expect(404);
    await as(ola).put('/api/gifts/notes').send({ type: 'contact', uuid: 'nope', note: 'x' }).expect(404);
  });

  it("a group's note is hidden from the group's own members, as a person's is from them", async () => {
    const group = (await as(ola).post('/api/companies').send({ name: 'Korpset' }).expect(201)).body.company.uuid as string;
    const idOf = async (table: string, uuid: string) => ((await db(table).where({ uuid }).first('id', 'tenant_id')) as { id: number; tenant_id: number });
    const karis = await idOf('contacts', kari.contactUuid);
    await db('contact_companies').insert({ contact_id: karis.id, company_id: (await idOf('companies', group)).id, tenant_id: karis.tenant_id });
    await as(ola).put('/api/gifts/notes').send({ type: 'company', uuid: group, note: 'Gavekort til noter' }).expect(200);
    await as(ola)
      .post(`/api/gifts/events/${lastYear}/recipients`)
      .send({ recipients: [{ company_uuids: [group] }] })
      .expect(201);

    // Last year's list: the row itself is no secret any more, only the note is kept from her.
    const noteFor = async (who: Member) =>
      (await plan(who, `?event=${lastYear}`)).recipients.flatMap((r) => r.members).find((m) => m.uuid === group)?.notes ?? null;
    expect(await noteFor(ola)).toBe('Gavekort til noter');
    expect(await noteFor(kari)).toBeNull();
    await as(kari).put('/api/gifts/notes').send({ type: 'company', uuid: group, note: 'x' }).expect(404);
  });
});
