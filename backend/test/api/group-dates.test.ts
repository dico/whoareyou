// A group's own dates («Juleavslutning», «Foreldremøte»): added, changed and removed
// through v2's routes, each write sending one group.changed; on the group page by day
// and time, with the dates of the groups above it but not below; checked input; another
// family gets a 404; the dates go with the group when it is deleted; and «Snart» on Hjem
// has the dates of the groups your family is in or you follow.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GroupDate, GroupPage, Upcoming, UpcomingItem } from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member;
let per: Member;
let tenantId: number;
const heard: AppEvent[] = [];
let stopListening: () => void;
let klasse = '';

/** The events (type and data) sent while `work` ran, the v1 bridge's included. */
async function eventsOf(work: () => Promise<unknown>) {
  heard.length = 0;
  await work();
  await settle(50);
  return heard.map((e) => ({ type: e.type, ...e.data }));
}

async function group(name: string, extra: Record<string, unknown> = {}) {
  const res = await as(ola).post('/api/companies').send({ name, type: 'class', ...extra }).expect(201);
  return res.body.company.uuid as string;
}

async function addDate(uuid: string, body: Record<string, unknown>) {
  const res = await as(ola).post(`/api/companies/${uuid}/dates`).send(body).expect(201);
  return res.body.id as number;
}

/** The page's dates, matching the contract strictly. */
async function dates(uuid = klasse) {
  const page = GroupPage.parse((await as(ola).get(`/api/companies/${uuid}/page`).expect(200)).body);
  return page.dates.map((d) => GroupDate.strict().parse(d));
}

async function firstDate() {
  const [first] = await dates();
  if (!first) throw new Error('No dates');
  return first;
}

beforeAll(async () => {
  const family = await createFamily(['Ola']);
  [ola] = family.members as [Member];
  tenantId = family.tenantId;
  [per] = (await createFamily(['Per'])).members as [Member];
  stopListening = on('*', (event) => {
    if (event.tenantId === tenantId) heard.push(event);
  });
  klasse = await group('3B');
});

afterAll(async () => {
  stopListening();
  await db.destroy();
});

describe('a group’s own dates', () => {
  it('adds dates, trimmed, with an empty time and note as none, sorted by day and time, announcing each', async () => {
    let id = 0;
    const events = await eventsOf(async () => {
      id = await addDate(klasse, {
        title: '  Juleavslutning ',
        date: '2026-12-17',
        time: '17:00',
        note: ' I gymsalen, ta med kake '
      });
    });
    expect(events).toEqual([{ type: 'group.changed', uuid: klasse }]);
    await addDate(klasse, { title: 'Foreldremøte', date: '2026-12-10', time: '', note: '' });
    await addDate(klasse, { title: 'Grøt i klassen', date: '2026-12-17', time: '11:30:00' });

    expect(await dates()).toEqual([
      { id: expect.any(Number), title: 'Foreldremøte', date: '2026-12-10', time: null, note: null, group: null },
      { id: expect.any(Number), title: 'Grøt i klassen', date: '2026-12-17', time: '11:30', note: null, group: null },
      {
        id,
        title: 'Juleavslutning',
        date: '2026-12-17',
        time: '17:00',
        note: 'I gymsalen, ta med kake',
        group: null
      }
    ]);
  });

  it('a missing title or a bad date or time is a 400 that names the field', async () => {
    const res = await as(ola)
      .post(`/api/companies/${klasse}/dates`)
      .send({ title: ' ', date: '2026-02-31', time: '25:00' })
      .expect(400);
    expect(res.body).toMatchObject({
      code: 'validation',
      fields: { title: expect.any(String), date: expect.any(String), time: expect.any(String) }
    });
    await as(ola).post(`/api/companies/${klasse}/dates`).send({ title: 'Uten dag' }).expect(400);
  });

  it('changes only what is sent, and removes a date, announcing each', async () => {
    const first = await firstDate();
    const changed = await eventsOf(() =>
      as(ola).put(`/api/companies/dates/${first.id}`).send({ time: '18:30' }).expect(204)
    );
    expect(changed).toEqual([{ type: 'group.changed', uuid: klasse }]);
    expect(await firstDate()).toEqual({ ...first, time: '18:30' });

    await as(ola).put(`/api/companies/dates/${first.id}`).send({ time: null, note: 'Gymsalen' }).expect(204);
    expect(await firstDate()).toEqual({ ...first, time: null, note: 'Gymsalen' });

    const removed = await eventsOf(() => as(ola).delete(`/api/companies/dates/${first.id}`).expect(204));
    expect(removed).toEqual([{ type: 'group.changed', uuid: klasse }]);
    expect((await dates()).map((d) => d.id)).not.toContain(first.id);
  });

  it('shows the dates of the groups above, marked with their group, but not those of subgroups', async () => {
    const jentene = await group('3B jentene', { parent_uuid: klasse });
    await addDate(jentene, { title: 'Overnatting', date: '2027-01-15' });
    const below = await dates(jentene);
    expect(below.find((d) => d.title === 'Overnatting')?.group).toBeNull();
    const above = (await dates()).map((d) => ({ ...d, group: { uuid: klasse, name: '3B' } }));
    expect(above.length).toBeGreaterThan(0);
    expect(below.filter((d) => d.group)).toEqual(above);
    expect((await dates()).map((d) => d.title)).not.toContain('Overnatting');
  });

  it('is a 404 for another family, which can neither add, change nor remove a date', async () => {
    const first = await firstDate();
    await as(per).post(`/api/companies/${klasse}/dates`).send({ title: 'X', date: '2026-12-01' }).expect(404);
    await as(per).put(`/api/companies/dates/${first.id}`).send({ title: 'X' }).expect(404);
    await as(per).delete(`/api/companies/dates/${first.id}`).expect(404);
    await as(ola).put('/api/companies/dates/999999').send({ title: 'X' }).expect(404);
    expect(await firstDate()).toEqual(first);
  });

  it('go with the group when it is deleted', async () => {
    const leir = await group('Leirskole');
    await addDate(leir, { title: 'Avreise', date: '2027-05-03' });
    const { id } = (await db('companies').where({ uuid: leir }).first('id')) as { id: number };
    await as(ola).delete(`/api/companies/${leir}`).expect(200);
    expect(await db('group_dates').where({ company_id: id })).toEqual([]);
  });
});

describe('«Snart» on Hjem', () => {
  it('has the dates of groups your family is in, the groups above them and groups you follow, saying who is there', async () => {
    const ella = (await as(ola).post('/api/contacts').send({ first_name: 'Ella' }).expect(201)).body.contact
      .uuid as string;
    await as(ola)
      .post('/api/relationships')
      .send({ contact_uuid: ella, related_contact_uuid: ola.contactUuid, type: 'parent' })
      .expect(201);
    const skole = await group('Lilleby skole', { type: 'school' });
    const klasse3c = await group('3C', { parent_uuid: skole });
    await as(ola).post(`/api/companies/${klasse3c}/employees`).send({ contact_uuid: ella }).expect(201);
    const kor = await group('Koret', { type: 'club' });
    await as(ola).put(`/api/companies/${kor}`).send({ is_followed: true }).expect(200);
    const fotball = await group('Fotball', { type: 'team' });

    await addDate(klasse3c, { title: 'Juleavslutning', date: '2026-12-17', time: '17:00', note: 'Ta med kake' });
    await addDate(skole, { title: 'Julekonsert', date: '2026-12-17', time: '12:00' });
    await addDate(kor, { title: 'Konsert', date: '2026-12-13' });
    await addDate(fotball, { title: 'Cup', date: '2026-12-12' });
    await addDate(klasse3c, { title: 'Vinterferie', date: '2027-02-22' });

    const res = await as(ola).get('/api/calendar/upcoming?from=2026-12-10&days=21').expect(200);
    const items = Upcoming.parse(res.body).items.filter((i) => i.kind === 'group_date');
    const strict = UpcomingItem.options.find((o) => o.shape.kind.value === 'group_date');
    for (const item of items) {
      strict?.strict().parse(item);
    }
    const withElla = [{ uuid: ella, first_name: 'Ella', last_name: null }];
    expect(items).toEqual([
      {
        kind: 'group_date',
        date: '2026-12-13',
        event: { id: expect.any(Number), title: 'Konsert', time: null, note: null },
        group: { uuid: kor, name: 'Koret', type: 'club' },
        family: []
      },
      {
        kind: 'group_date',
        date: '2026-12-17',
        event: { id: expect.any(Number), title: 'Julekonsert', time: '12:00', note: null },
        group: { uuid: skole, name: 'Lilleby skole', type: 'school' },
        family: withElla
      },
      {
        kind: 'group_date',
        date: '2026-12-17',
        event: { id: expect.any(Number), title: 'Juleavslutning', time: '17:00', note: 'Ta med kake' },
        group: { uuid: klasse3c, name: '3C', type: 'class' },
        family: withElla
      }
    ]);
  });
});
