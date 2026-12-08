// v2's gift screens: the plan for an occasion (who is on it, what they have,
// what is left), a person's history (what they got and from whom), and the
// person page's gift card rule. Dates are relative to today, since the rules
// look ahead from today.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContactProfile,
  GiftCard,
  GiftHistory,
  GiftPlanning,
  HistoryWish,
  PlanPerson
} from '../../../shared/contracts/src/index.ts';
import { daysBetween, today } from '../../src/domain/gifts/insight.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
const people: Record<string, string> = {};
const events: Record<string, string> = {};
const gifts: Record<string, string> = {};
let wish: number;

function inDays(n: number): string {
  const d = new Date(`${today()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function gift(body: object, who = ola): Promise<string> {
  return (await as(who).post('/api/gifts/orders').send(body).expect(201)).body.uuid as string;
}

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
  for (const name of ['Jonas', 'Aud', 'Per', 'Lise']) {
    people[name] = (await as(ola).post('/api/contacts').send({ first_name: name, last_name: 'Berg' }).expect(201)).body
      .contact.uuid;
  }
  const event = async (key: string, body: object) => {
    events[key] = (await as(ola).post('/api/gifts/events').send(body).expect(201)).body.uuid;
  };
  await event('now', { name: 'Jul i år', event_type: 'christmas', event_date: inDays(20) });
  await event('last', { name: 'Jul i fjor', event_type: 'christmas', event_date: inDays(-345) });
  await event('older', { name: 'Jul for to år siden', event_type: 'christmas', event_date: inDays(-710) });

  // Last year everyone got something from the family.
  await gift({ title: 'Kaffekvern', event_uuid: events.last, recipient_uuids: [people.Jonas], status: 'given' });
  await gift({ title: 'Lego City', event_uuid: events.last, recipient_uuids: [people.Aud], status: 'given' });
  await gift({ title: 'Ullsokker', event_uuid: events.last, recipient_uuids: [people.Per], status: 'given' });
  await gift({ title: 'Lego Technic', event_uuid: events.older, recipient_uuids: [people.Aud], status: 'given' });
  await gift({ title: 'Store dinosaurleksikon', event_uuid: events.older, recipient_uuids: [people.Aud], status: 'given' });

  // This year: an idea for Aud from her wishlist, a bought gift for Per, nothing for Jonas yet.
  const list = (await as(ola).post('/api/gifts/wishlists').send({ contact_uuid: people.Aud, name: 'Ønsker' })).body.uuid;
  wish = (await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Lego Grotten', priority: 2 })).body.id;
  await as(ola).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Dinosaurleksikon' }).expect(201);
  gifts.idea = await gift({
    title: 'Lego Grotten',
    event_uuid: events.now,
    recipient_uuids: [people.Aud],
    wishlist_item_id: wish
  });
  gifts.bought = await gift({
    title: 'Hodelykt',
    event_uuid: events.now,
    recipient_uuids: [people.Per],
    status: 'purchased',
    price: 499,
    visibility: 'shared'
  });
  // Kari has a private idea for Jonas; Ola cannot see it.
  gifts.secret = await gift({ title: 'Kortspill', event_uuid: events.now, recipient_uuids: [people.Jonas] }, kari);
  // Aud gave the family something this Christmas.
  gifts.got = await gift({
    title: 'Sjokolade',
    event_uuid: events.now,
    order_type: 'incoming',
    status: 'given',
    giver_uuids: [people.Aud],
    recipient_uuids: [ola.contactUuid, kari.contactUuid]
  });
});

afterAll(async () => {
  await db.destroy();
});

const strictPlanning = GiftPlanning.extend({
  people: PlanPerson.extend({ gifts: GiftCard.strict().array() }).strict().array(),
  received: GiftCard.strict().array()
}).strict();

async function planning(query = '', who = ola) {
  return strictPlanning.parse((await as(who).get(`/api/gifts/planning${query}`).expect(200)).body);
}

describe('the plan', () => {
  it('opens the next occasion, with everyone who got something last time', async () => {
    const plan = await planning();
    expect(plan.occasion).toMatchObject({ uuid: events.now, name: 'Jul i år', date: inDays(20), event_type: 'christmas' });
    expect(plan.occasions.map((o) => o.uuid)).toEqual([events.now, events.last, events.older]);

    const byName = Object.fromEntries(plan.people.map((p) => [p.person.first_name, p]));
    expect(Object.keys(byName)).toEqual(['Aud', 'Jonas', 'Per']);
    expect(byName.Jonas).toMatchObject({ state: 'missing', gifts: [], last: { title: 'Kaffekvern', date: inDays(-345) } });
    expect(byName.Aud).toMatchObject({
      state: 'idea',
      last: { title: 'Lego City' },
      wishes: 1,
      gifts: [expect.objectContaining({ uuid: gifts.idea, from_wishlist: true, status: 'idea', ours: true })]
    });
    expect(byName.Per).toMatchObject({ state: 'ready', gifts: [expect.objectContaining({ price: '499.00' })] });
    expect(plan.totals).toEqual({ people: 3, ready: 1, ideas: 1, missing: 1, spent: 499 });
    expect(plan.received).toEqual([
      expect.objectContaining({ uuid: gifts.got, order_type: 'incoming', ours: false, givers: [expect.objectContaining({ uuid: people.Aud })] })
    ]);
  });

  it('each member sees their own private ideas', async () => {
    const jonas = (await planning('', kari)).people.find((p) => p.person.uuid === people.Jonas);
    expect(jonas).toMatchObject({ state: 'idea', gifts: [expect.objectContaining({ uuid: gifts.secret })] });
  });

  it('opens an occasion asked for, and 404 for one that is not there', async () => {
    const plan = await planning(`?event=${events.last}`);
    expect(plan.occasion?.uuid).toBe(events.last);
    expect(plan.people.every((p) => p.state === 'ready')).toBe(true);
    await as(ola).get('/api/gifts/planning?event=nope').expect(404);
  });

  it('a loose idea counts for someone on the plan', async () => {
    const loose = await gift({ title: 'Termos', recipient_uuids: [people.Jonas] });
    const jonas = (await planning()).people.find((p) => p.person.uuid === people.Jonas);
    expect(jonas).toMatchObject({ state: 'idea', gifts: [expect.objectContaining({ uuid: loose, event_uuid: null })] });
    await as(ola).delete(`/api/gifts/orders/${loose}`).expect(200);
  });

  it('an occasion has a budget once set; v1 leaves it alone, and a blank or 0 clears it', async () => {
    const put = (body: object) => as(ola).put(`/api/gifts/events/${events.now}`).send(body).expect(200);
    expect((await planning()).occasion?.budget).toBeNull();
    await put({ budget: '9000' });
    expect((await planning()).occasion?.budget).toBe('9000.00');
    await put({ name: 'Jul i år', event_type: 'christmas' }); // v1's form has no budget
    expect((await planning()).occasion?.budget).toBe('9000.00');
    await put({ budget: '' });
    expect((await planning()).occasion?.budget).toBeNull();
    await put({ budget: 500 });
    await put({ budget: 0 });
    expect((await planning()).occasion?.budget).toBeNull();
    await as(ola).put(`/api/gifts/events/${events.now}`).send({ budget: -5 }).expect(400);

    const party = (
      await as(ola)
        .post('/api/gifts/events')
        .send({ name: 'Fest', event_type: 'other', event_date: inDays(400), budget: 1500 })
        .expect(201)
    ).body.uuid as string;
    expect((await planning(`?event=${party}`)).occasion?.budget).toBe('1500.00');
    await as(ola).delete(`/api/gifts/events/${party}`).expect(200);
  });
});

describe('the history', () => {
  const strictHistory = GiftHistory.extend({
    wishes: HistoryWish.strict().array(),
    planned: GiftCard.strict().array()
  }).strict();

  it('answers what she got, and from whom, newest occasion first', async () => {
    const history = strictHistory.parse((await as(ola).get(`/api/gifts/history/${people.Aud}`).expect(200)).body);
    expect(history.person).toMatchObject({ uuid: people.Aud, first_name: 'Aud' });
    expect(history.received.map((g) => [g.occasion?.name, g.gifts.map((x) => x.title)])).toEqual([
      ['Jul i fjor', ['Lego City']],
      ['Jul for to år siden', expect.arrayContaining(['Lego Technic', 'Store dinosaurleksikon'])]
    ]);
    expect(history.received[0]?.gifts[0]).toMatchObject({ ours: true, status: 'given' });
    expect(history.given).toEqual([
      expect.objectContaining({ occasion: expect.objectContaining({ uuid: events.now }), gifts: [expect.objectContaining({ title: 'Sjokolade' })] })
    ]);
    expect(history.planned.map((g) => g.uuid)).toEqual([gifts.idea]);
    expect(history.count).toBe(3);
    expect(history.since).toBe(Number(inDays(-710).slice(0, 4)));
  });

  it('shows her wishes: the one chosen as an idea, and one like a gift she already got', async () => {
    const history = GiftHistory.parse((await as(ola).get(`/api/gifts/history/${people.Aud}`).expect(200)).body);
    expect(history.wishes).toEqual([
      expect.objectContaining({ id: wish, title: 'Lego Grotten', chosen: gifts.idea, similar: null }),
      expect.objectContaining({
        title: 'Dinosaurleksikon',
        chosen: null,
        similar: { title: 'Store dinosaurleksikon', occasion: 'Jul for to år siden', date: inDays(-710) }
      })
    ]);
    expect(history.insight).toEqual({
      repeated: { word: 'Lego', times: 2, event_type: 'christmas' },
      open_wishes: 1
    });
  });

  it('knows the next occasion to give her something', async () => {
    const history = GiftHistory.parse((await as(ola).get(`/api/gifts/history/${people.Aud}`).expect(200)).body);
    expect(history.occasion).not.toBeNull();
    expect(history.occasion?.days).toBeLessThanOrEqual(20);
    expect(daysBetween(today(), history.occasion?.date ?? '')).toBe(history.occasion?.days);
  });

  it('404 for someone the caller cannot see', async () => {
    const hidden = (await as(kari).post('/api/contacts').send({ first_name: 'Hemmelig', visibility: 'private' })).body
      .contact.uuid;
    await as(ola).get(`/api/gifts/history/${hidden}`).expect(404);
  });
});

describe('the person page', () => {
  const sections = async (uuid: string) =>
    ContactProfile.parse((await as(ola).get(`/api/contacts/${uuid}/profile`).expect(200)).body).sections;

  it('shows the gift card for someone the family gives to, with an occasion close', async () => {
    expect((await sections(people.Aud as string)).gifts).toBe(true);
  });

  it('not for an acquaintance, even with an occasion close', async () => {
    await as(ola)
      .post('/api/gifts/events')
      .send({ name: 'Lises bryllup', event_type: 'wedding', event_date: inDays(10), honoree_contact_uuids: [people.Lise] })
      .expect(201);
    expect((await sections(people.Lise as string)).gifts).toBe(false);
  });
});
