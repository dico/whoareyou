// The date of death in «Rediger» and the «Gikk bort» life event go together (11 Dec 2026).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;
let egil: string;

beforeAll(async () => {
  const family = await createFamily(['Ola']);
  [ola] = family.members as [Member];
  egil = (await as(ola).post('/api/contacts').send({ first_name: 'Egil', last_name: 'Holten' }).expect(201)).body
    .contact.uuid as string;
});

afterAll(async () => {
  await db.destroy();
});

const passedAway = async () => {
  const { id } = (await db('contacts').where({ uuid: egil }).first('id')) as { id: number };
  return (await db('life_events')
    .join('life_event_types', 'life_events.event_type_id', 'life_event_types.id')
    .where({ 'life_events.contact_id': id, 'life_event_types.name': 'passed_away' })
    .select('life_events.id', 'life_events.event_date')) as { id: number; event_date: Date | string }[];
};
// A DATE comes back as local midnight: read it in local time, not UTC (a day early in Norway).
const day = (d: Date | string) =>
  d instanceof Date
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    : String(d).slice(0, 10);

describe('date of death and «Gikk bort»', () => {
  it('a date set in the form makes the event, a new date moves it, and clearing it removes it', async () => {
    await as(ola).put(`/api/contacts/${egil}`).send({ deceased_date: '2024-12-12' }).expect(200);
    let events = await passedAway();
    expect(events).toHaveLength(1);
    expect(day(events[0]!.event_date)).toBe('2024-12-12');

    await as(ola).put(`/api/contacts/${egil}`).send({ deceased_date: '2024-12-11' }).expect(200);
    events = await passedAway();
    expect(events).toHaveLength(1);
    expect(day(events[0]!.event_date)).toBe('2024-12-11');

    await as(ola).put(`/api/contacts/${egil}`).send({ deceased_date: null }).expect(200);
    expect(await passedAway()).toEqual([]);
  });

  it('keeps an event someone wrote in when the date is cleared', async () => {
    await as(ola).put(`/api/contacts/${egil}`).send({ deceased_date: '2024-12-12' }).expect(200);
    const [event] = await passedAway();
    await db('life_events').where({ id: event!.id }).update({ description: 'Sovnet inn hjemme' });
    await as(ola).put(`/api/contacts/${egil}`).send({ deceased_date: null }).expect(200);
    expect(await passedAway()).toHaveLength(1);
  });
});
