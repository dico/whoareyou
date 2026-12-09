// v2's reading of posts and «Snart»: GET /api/posts/timeline, GET /api/posts/memories/day,
// hide-memory, GET /api/calendar/upcoming, and the circles the composer offers. Strict contracts, so a field the API adds
// but the contract lacks fails here. Who is close is unit tested in closeness.test.ts.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  HiddenPosts,
  MemoryDay,
  MemoryPost,
  MyCircles,
  PostMedia,
  PostPerson,
  TimelinePage,
  TimelinePost,
  Upcoming,
  UpcomingItem
} from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member, kari: Member;
const ids: Record<string, string> = {};

const strictPost = TimelinePost.extend({
  author: TimelinePost.shape.author.unwrap().strict().nullable(),
  about: PostPerson.strict().nullable(),
  group: TimelinePost.shape.group.unwrap().strict().nullable(),
  people: PostPerson.strict().array(),
  media: PostMedia.strict().array(),
  link_preview: TimelinePost.shape.link_preview.unwrap().strict().nullable()
}).strict();

const strictPage = TimelinePage.extend({
  posts: strictPost.array(),
  others: HiddenPosts.extend({ people: HiddenPosts.shape.people.element.strict().array() }).strict()
}).strict();

const strictMemories = MemoryDay.extend({
  posts: strictPost.extend({ years_ago: MemoryPost.shape.years_ago }).strict().array()
}).strict();

async function person(first_name: string, extra: Record<string, unknown> = {}) {
  const res = await as(ola).post('/api/contacts').send({ first_name, last_name: 'Nordby', ...extra }).expect(201);
  ids[first_name] = res.body.contact.uuid as string;
  return ids[first_name] as string;
}

async function relate(contact: string, type: string, related: string) {
  const types = (await as(ola).get('/api/relationships/types').expect(200)).body.types as {
    id: number;
    name: string;
  }[];
  await as(ola)
    .post('/api/relationships')
    .send({
      contact_uuid: contact,
      related_contact_uuid: related,
      relationship_type_id: types.find((t) => t.name === type)?.id
    })
    .expect(201);
}

async function post(by: Member, label: string, body: Record<string, unknown>) {
  const res = await as(by).post('/api/posts').send(body).expect(201);
  ids[label] = res.body.post.uuid as string;
  return ids[label] as string;
}

const bodies = (page: { posts: { body: string }[] }) => page.posts.map((p) => p.body);

beforeAll(async () => {
  fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
  await relate(ola.contactUuid, 'spouse', kari.contactUuid);
  // Jonas is Ola's child (Ola is Jonas's parent)
  await relate(await person('Jonas', { birth_day: 12, birth_month: 12, birth_year: 2017 }), 'parent', ola.contactUuid);
  await person('Marte', { last_name: 'Haugen', birth_day: 10, birth_month: 12 });
  const klasse = await as(ola).post('/api/companies').send({ name: '3B', type: 'school' }).expect(201);
  const kor = await as(ola).post('/api/companies').send({ name: 'Koret', type: 'club' }).expect(201);
  ids['3B'] = klasse.body.company.uuid as string;
  ids.Koret = kor.body.company.uuid as string;
  await db('companies').where({ uuid: ids.Koret }).update({ is_followed: true });

  await post(ola, 'note', { body: 'Et notat', post_date: '2026-11-01' });
  await post(kari, 'jonas', { body: 'Jonas på ski', post_date: '2026-11-02', about_contact_uuid: ids.Jonas });
  await post(ola, 'marte1', { body: 'Marte flyttet', post_date: '2026-11-03', about_contact_uuid: ids.Marte });
  await post(ola, 'both', {
    body: `Middag med @[${ids.Marte}:Marte] og @[${ids.Jonas}:Jonas]`,
    post_date: '2026-11-04',
    contact_uuids: [ids.Marte, ids.Jonas],
    place: 'Hytta, Oppdal'
  });
  await post(ola, 'class', { body: 'Foreldremøte', post_date: '2026-11-05', company_uuid: ids['3B'] });
  await post(ola, 'choir', { body: 'Konsert', post_date: '2026-11-06', company_uuid: ids.Koret });
  await post(ola, 'marte2', { body: 'Marte fikk jobb', post_date: '2026-11-07', about_contact_uuid: ids.Marte });
  await post(kari, 'secret', { body: 'Bare for Kari', post_date: '2026-11-08', visibility: 'private' });
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/posts/timeline', () => {
  it('pages through everything you can see, newest first', async () => {
    const first = strictPage.parse((await as(ola).get('/api/posts/timeline?scope=all&limit=3').expect(200)).body);
    expect(bodies(first)).toEqual(['Marte fikk jobb', 'Konsert', 'Foreldremøte']);
    expect(first.next).not.toBeNull();
    expect(first.others).toEqual({ count: 0, people: [] });

    const second = strictPage.parse(
      (await as(ola).get(`/api/posts/timeline?scope=all&limit=3&cursor=${first.next}`).expect(200)).body
    );
    expect(bodies(second)).toEqual([
      `Middag med @[${ids.Marte}:Marte] og @[${ids.Jonas}:Jonas]`,
      'Marte flyttet',
      'Jonas på ski'
    ]);
    const last = strictPage.parse(
      (await as(ola).get(`/api/posts/timeline?scope=all&limit=3&cursor=${second.next}`).expect(200)).body
    );
    expect(bodies(last)).toEqual(['Et notat']);
    expect(last.next).toBeNull();
  });

  it('tells who wrote it, who it is about and who is close', async () => {
    const page = strictPage.parse((await as(ola).get('/api/posts/timeline?scope=all&limit=10').expect(200)).body);
    const byBody = new Map(page.posts.map((p) => [p.body.slice(0, 6), p]));
    expect(byBody.get('Jonas ')).toMatchObject({
      author: { uuid: kari.contactUuid, name: 'Kari Test' },
      about: { uuid: ids.Jonas, first_name: 'Jonas', close: true },
      close: true
    });
    expect(byBody.get('Middag')).toMatchObject({
      about: null,
      place: 'Hytta, Oppdal',
      people: [
        { uuid: ids.Jonas, close: true },
        { uuid: ids.Marte, close: false }
      ],
      close: true
    });
    expect(byBody.get('Foreld')).toMatchObject({ group: { uuid: ids['3B'], name: '3B' }, close: false });
    expect(byBody.get('Konser')).toMatchObject({ close: true });
    expect(byBody.get('Et not')).toMatchObject({ close: true, people: [], about: null });
    expect(page.posts.some((p) => p.body === 'Bare for Kari')).toBe(false);
  });

  it('leaves out posts about others under «Nære», and says what was left out', async () => {
    const first = strictPage.parse((await as(ola).get('/api/posts/timeline?scope=close&limit=2').expect(200)).body);
    expect(bodies(first)).toEqual(['Konsert', `Middag med @[${ids.Marte}:Marte] og @[${ids.Jonas}:Jonas]`]);
    // «Marte fikk jobb» before and «Foreldremøte» between; «Marte flyttet» belongs to the next page
    expect(first.others).toEqual({
      count: 2,
      people: [{ uuid: ids.Marte, first_name: 'Marte', last_name: 'Haugen', avatar: null }]
    });

    const rest = strictPage.parse(
      (await as(ola).get(`/api/posts/timeline?scope=close&limit=2&cursor=${first.next}`).expect(200)).body
    );
    expect(bodies(rest)).toEqual(['Jonas på ski', 'Et notat']);
    expect(rest.next).toBeNull();
    expect(rest.others.count).toBe(1);
  });

  it('shows one person’s posts for their Tidslinje tab', async () => {
    const page = strictPage.parse(
      (await as(ola).get(`/api/posts/timeline?scope=all&contact=${ids.Jonas}`).expect(200)).body
    );
    expect(page.posts.map((p) => p.uuid)).toEqual([ids.both, ids.jonas]);
    await as(ola).get('/api/posts/timeline?contact=nobody').expect(404);
    await as(ola).get('/api/posts/timeline?cursor=rubbish').expect(400);
  });

  it('counts comments and reactions, and whether you reacted', async () => {
    await as(kari).post(`/api/posts/${ids.note}/comments`).send({ body: 'Fint' }).expect(201);
    await as(kari).post(`/api/posts/${ids.note}/reactions`).send({}).expect(200);
    const page = strictPage.parse((await as(ola).get('/api/posts/timeline?scope=all&limit=10').expect(200)).body);
    expect(page.posts.find((p) => p.uuid === ids.note)).toMatchObject({
      comment_count: 1,
      reaction_count: 1,
      reacted: false,
      reaction_names: ['Kari']
    });
  });

  it('shows a group’s posts, with the groups under it, for its Tidslinje tab', async () => {
    const girls = await as(ola)
      .post('/api/companies')
      .send({ name: '3B jentene', type: 'club', parent_uuid: ids['3B'] })
      .expect(201);
    const girlsUuid = girls.body.company.uuid as string;
    await post(kari, 'girls', { body: 'Jentekveld', post_date: '2026-10-01', company_uuid: girlsUuid });
    await post(kari, 'class-private', {
      body: 'Bare Kari ser',
      post_date: '2026-10-02',
      company_uuid: ids['3B'],
      visibility: 'private'
    });

    const klass = strictPage.parse(
      (await as(ola).get(`/api/posts/timeline?scope=all&group=${ids['3B']}`).expect(200)).body
    );
    expect(klass.posts.map((p) => p.uuid)).toEqual([ids.class, ids.girls]);
    expect(klass.posts[1]?.group).toEqual({ uuid: girlsUuid, name: '3B jentene' });

    const choir = strictPage.parse(
      (await as(ola).get(`/api/posts/timeline?scope=all&group=${ids.Koret}`).expect(200)).body
    );
    expect(choir.posts.map((p) => p.uuid)).toEqual([ids.choir]);
    await as(ola).get('/api/posts/timeline?group=nobody').expect(404);
  });
});

describe('GET /api/circles/mine', () => {
  it('lists the circles you are in, for who may see a post', async () => {
    await as(ola).post('/api/circles').send({ name: 'Foreldre', user_uuids: [ola.uuid, kari.uuid] }).expect(201);
    await as(ola).post('/api/circles').send({ name: 'Bare Kari', user_uuids: [kari.uuid] }).expect(201);
    const strictCircles = MyCircles.extend({ circles: MyCircles.shape.circles.element.strict().array() }).strict();
    const mine = strictCircles.parse((await as(ola).get('/api/circles/mine').expect(200)).body);
    expect(mine.circles.map((c) => c.name)).toEqual(['Foreldre']);
  });
});

describe('GET /api/posts/memories/day', () => {
  beforeAll(async () => {
    await post(ola, 'last-year', { body: 'Pepperkakebaking hos Line', post_date: '2025-12-05' });
    await post(ola, 'old', { body: 'Marte på skøyter', post_date: '2022-12-05', about_contact_uuid: ids.Marte });
    await post(ola, 'yesterday', { body: 'Første snøen', post_date: '2021-12-04' });
    await post(ola, 'this-year', { body: 'I dag', post_date: '2026-12-05' });
  });

  it('gives this day in earlier years, with years ago and a close highlight', async () => {
    const day = strictMemories.parse(
      (await as(ola).get('/api/posts/memories/day?date=2026-12-05').expect(200)).body
    );
    expect(day).toMatchObject({ date: '2026-12-05', days: 1, highlight: ids['last-year'] });
    expect(day.posts.map((p) => [p.body, p.years_ago, p.close])).toEqual([
      ['Pepperkakebaking hos Line', 1, true],
      ['Marte på skøyter', 4, false]
    ]);
  });

  it('takes the week around the day', async () => {
    const week = strictMemories.parse(
      (await as(ola).get('/api/posts/memories/day?date=2026-12-05&days=7').expect(200)).body
    );
    expect(week.posts.map((p) => [p.body, p.years_ago])).toContainEqual(['Første snøen', 5]);
  });

  it('never shows a hidden memory again, for you only', async () => {
    await as(ola).post(`/api/posts/${ids['last-year']}/hide-memory`).expect(204);
    await as(ola).post(`/api/posts/${ids['last-year']}/hide-memory`).expect(204);
    const day = MemoryDay.parse((await as(ola).get('/api/posts/memories/day?date=2026-12-05').expect(200)).body);
    expect(day.posts.map((p) => p.uuid)).toEqual([ids.old]);
    expect(day.highlight).toBe(ids.old);

    const forKari = MemoryDay.parse((await as(kari).get('/api/posts/memories/day?date=2026-12-05').expect(200)).body);
    expect(forKari.posts.map((p) => p.uuid)).toContain(ids['last-year']);

    await as(ola).delete(`/api/posts/${ids['last-year']}/hide-memory`).expect(204);
    const back = MemoryDay.parse((await as(ola).get('/api/posts/memories/day?date=2026-12-05').expect(200)).body);
    expect(back.posts).toHaveLength(2);
  });

  it('rejects a date that does not exist', async () => {
    await as(ola).get('/api/posts/memories/day?date=2026-02-30').expect(400);
    await as(ola).get('/api/posts/memories/day?date=igår').expect(400);
  });
});

describe('GET /api/calendar/upcoming', () => {
  beforeAll(async () => {
    await as(ola)
      .put(`/api/contacts/${kari.contactUuid}`)
      .send({ birth_day: 20, birth_month: 12, birth_year: 1985 })
      .expect(200);
    await as(ola).put(`/api/contacts/${ola.contactUuid}`).send({ birth_day: 8, birth_month: 12 }).expect(200);
    const contact = async (uuid: string) => (await db('contacts').where({ uuid }).first('id')).id as number;
    const jonas = await contact(ids.Jonas as string);

    // A birthday gift event for Jonas with a present bought, and Christmas
    const [birthday] = await db('gift_events').insert({
      uuid: `ev-${fam.tenantId}-1`,
      tenant_id: fam.tenantId,
      name: 'Jonas 9 år',
      event_type: 'birthday',
      event_date: '2026-12-13',
      created_by: ola.id
    });
    await db('gift_event_honorees').insert({ event_id: birthday, contact_id: jonas });
    const order = (event: number, status: string, n: number, extra: Record<string, unknown> = {}) => ({
      uuid: `or-${fam.tenantId}-${event}-${n}`,
      tenant_id: fam.tenantId,
      event_id: event,
      title: `Gave ${n}`,
      status,
      order_type: 'outgoing',
      visibility: 'shared',
      created_by: ola.id,
      ...extra
    });
    await db('gift_orders').insert(order(birthday as number, 'purchased', 1));
    const [christmas] = await db('gift_events').insert({
      uuid: `ev-${fam.tenantId}-2`,
      tenant_id: fam.tenantId,
      name: 'Jul 2026',
      event_type: 'christmas',
      event_date: '2026-12-24',
      created_by: ola.id
    });
    await db('gift_orders').insert([
      order(christmas as number, 'wrapped', 1),
      order(christmas as number, 'idea', 2),
      order(christmas as number, 'cancelled', 3),
      order(christmas as number, 'purchased', 4, { visibility: 'private', created_by: kari.id })
    ]);

    // Married 15 December 2010, remembered every year
    const married = await db('life_event_types').where({ name: 'married', is_system: true }).first('id');
    const [event] = await db('life_events').insert({
      uuid: `le-${fam.tenantId}`,
      tenant_id: fam.tenantId,
      contact_id: await contact(ola.contactUuid),
      event_type_id: married.id,
      event_date: '2010-12-15',
      remind_annually: true,
      created_by: ola.id
    });
    await db('life_event_contacts').insert({ life_event_id: event, contact_id: await contact(kari.contactUuid) });
  });

  /** Each kind of item strictly, so a field the API adds but the contract lacks fails. */
  function strictUpcoming(raw: unknown) {
    const list = Upcoming.strict().parse(raw);
    for (const item of (raw as { items: { kind: string }[] }).items) {
      const option = UpcomingItem.options.find((o) => o.shape.kind.value === item.kind);
      expect(option, `kind ${item.kind}`).toBeDefined();
      option?.strict().parse(item);
    }
    return list;
  }

  it('lists birthdays of close people, yearly events and gift occasions in date order', async () => {
    const res = await as(ola).get('/api/calendar/upcoming?from=2026-12-05&days=21').expect(200);
    const list = strictUpcoming(res.body);
    expect(list).toMatchObject({ from: '2026-12-05', days: 21 });
    expect(
      list.items.map((i) => [
        i.kind,
        i.date,
        i.kind === 'gift_event' ? i.event.name : i.kind === 'group_date' ? i.event.title : i.person.first_name
      ])
    ).toEqual([
      ['birthday', '2026-12-12', 'Jonas'],
      ['anniversary', '2026-12-15', 'Ola'],
      ['birthday', '2026-12-20', 'Kari'],
      ['gift_event', '2026-12-24', 'Jul 2026']
    ]);
    // Not Marte (an acquaintance) and not yourself
    expect(list.items[0]).toMatchObject({ age: 9, gift: 'bought', context: { kind: 'relation', type: 'child' } });
    expect(list.items[1]).toMatchObject({ years: 16, event_type: 'married', with: { uuid: kari.contactUuid } });
    expect(list.items[2]).toMatchObject({ age: 41, gift: null });
    // Kari's private present is not Ola's to count, and cancelled ones do not count
    expect(list.items[3]).toMatchObject({ gifts: { ready: 1, total: 2 } });
  });

  it('wraps around new year', async () => {
    const list = Upcoming.parse((await as(ola).get('/api/calendar/upcoming?from=2026-12-21&days=14').expect(200)).body);
    expect(list.items.map((i) => i.date)).toEqual(['2026-12-24']);
    const later = Upcoming.parse((await as(ola).get('/api/calendar/upcoming?from=2027-12-01&days=31').expect(200)).body);
    expect(later.items.filter((i) => i.kind === 'birthday').map((i) => i.date)).toEqual(['2027-12-12', '2027-12-20']);
  });

  it('leaves out birthdays and yearly days you never want notifications about, under «Alle» too', async () => {
    const never = async (contact_uuid: string, type: string) =>
      (await as(ola).post('/api/notifications/overrides').send({ contact_uuid, type, mode: 'never' }).expect(201))
        .body.id as number;
    const overrides = [await never(ids.Jonas as string, 'birthday'), await never(ola.contactUuid, 'anniversary')];
    const people = async (who: Member, scope: string) =>
      Upcoming.parse(
        (await as(who).get(`/api/calendar/upcoming?from=2026-12-05&days=21&scope=${scope}`).expect(200)).body
      ).items.flatMap((i) => (i.kind === 'birthday' || i.kind === 'anniversary' ? [`${i.kind} ${i.person.first_name}`] : []));
    try {
      expect(await people(ola, 'close')).toEqual(['birthday Kari']);
      expect(await people(ola, 'all')).toEqual(['birthday Marte', 'birthday Kari']);
      // Ola's choice only: Kari still sees them
      expect(await people(kari, 'close')).toEqual(['birthday Ola', 'birthday Jonas', 'anniversary Ola']);
    } finally {
      for (const id of overrides) await as(ola).delete(`/api/notifications/overrides/${id}`).expect(200);
    }
    expect(await people(ola, 'close')).toEqual(['birthday Jonas', 'anniversary Ola', 'birthday Kari']);
  });
});
