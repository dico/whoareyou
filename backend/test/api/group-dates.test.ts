// A group's own dates («Juleavslutning», «Foreldremøte»): added, changed and removed
// through v2's routes, each write sending one group.changed; on the group page by day
// and time, the group's own only; checked input; another family gets a 404; and the
// dates go with the group when it is deleted.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GroupDate, GroupPage } from '../../../shared/contracts/src/index.ts';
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
      { id: expect.any(Number), title: 'Foreldremøte', date: '2026-12-10', time: null, note: null },
      { id: expect.any(Number), title: 'Grøt i klassen', date: '2026-12-17', time: '11:30', note: null },
      { id, title: 'Juleavslutning', date: '2026-12-17', time: '17:00', note: 'I gymsalen, ta med kake' }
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

  it('shows the group’s own dates, not its subgroups’', async () => {
    const jentene = await group('3B jentene', { parent_uuid: klasse });
    await addDate(jentene, { title: 'Overnatting', date: '2027-01-15' });
    expect((await dates(jentene)).map((d) => d.title)).toEqual(['Overnatting']);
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
