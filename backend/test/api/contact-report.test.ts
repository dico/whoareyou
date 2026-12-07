// POST /api/reports/contacts, the contact overview (v1's /contacts/overview, v2's table).
// Written against v1's route before it moved to domain/contacts/report.ts, so the move keeps
// what v1 relies on: each filter, each column, and that nobody you cannot see is shown, not
// even as someone's parent. Every answer must match the contract exactly.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ContactReport } from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
const uuids: Record<string, string> = {};
const fieldTypes: Record<string, number> = {};

async function person(first_name: string, extra: Record<string, unknown> = {}, by = ola) {
  const res = await as(by).post('/api/contacts').send({ first_name, ...extra }).expect(201);
  uuids[first_name] = res.body.contact.uuid as string;
  return uuids[first_name];
}

/** `related` is `contact`'s `type`. */
async function relate(contact: string, type: string, related: string) {
  await as(ola)
    .post('/api/relationships')
    .send({ contact_uuid: contact, related_contact_uuid: related, type })
    .expect(201);
}

async function field(contact: string, type: string, value: string, label?: string, by = ola) {
  await as(by)
    .post(`/api/contacts/${contact}/fields`)
    .send({ field_type_id: fieldTypes[type], value, label })
    .expect(201);
}

async function join(group: string, contact: string, by = ola) {
  await as(by).post(`/api/companies/${group}/employees`).send({ contact_uuid: contact }).expect(201);
}

type Row = {
  uuid: string;
  first_name: string;
  fields: Record<string, { value: string; label: string | null }[]>;
  relations?: Record<string, { uuid: string; first_name: string; fields: Record<string, unknown> }[]>;
  address?: { street: string; postal_code: string; city: string } | null;
  groups?: { uuid: string; name: string }[];
  labels?: { name: string }[];
};

async function report(body: Record<string, unknown>, by = ola, status = 200) {
  const res = await as(by).post('/api/reports/contacts').send(body).expect(status);
  // The contract drops keys it does not know, so this fails on anything the API adds.
  if (status === 200) expect(ContactReport.parse(res.body)).toEqual(res.body);
  return res.body as { total: number; truncated: boolean; rows: Row[] };
}

const names = (rows: Row[]) => rows.map((r) => r.first_name).sort();

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
  const types = (await as(ola).get('/api/contacts/field-types/list').expect(200)).body.types as {
    id: number;
    name: string;
  }[];
  for (const t of types) fieldTypes[t.name] ??= t.id;

  const group = async (body: Record<string, unknown>) =>
    (await as(ola).post('/api/companies').send(body).expect(201)).body.company.uuid as string;
  const school = await group({ name: 'Lilleby skole', type: 'school' });
  const klasse = await group({ name: '9A', type: 'class', parent_uuid: school });
  uuids.school = school;
  uuids.klasse = klasse;

  await person('Ella', { last_name: 'Nordby', birth_day: 14, birth_month: 3, birth_year: 2012 });
  await person('Jonas', { last_name: 'Berg', birth_year: 2013 });
  await person('Ingrid', { last_name: 'Lie', birth_day: 2, birth_month: 3 });
  await person('Sofie', { last_name: 'Dahl', is_favorite: true });
  await person('Hemmelig');
  await person('Per', { last_name: 'Nordby' });
  await person('Mona', { last_name: 'Berg' });
  await person('Skjult', { visibility: 'private' }, kari);
  await person('Karis egen', { visibility: 'private' }, kari);

  for (const name of ['Ella', 'Jonas', 'Ingrid', 'Hemmelig']) await join(klasse, uuids[name] as string);
  await join(klasse, uuids['Karis egen'] as string, kari);
  await join(school, uuids.Sofie as string);
  await as(ola).put(`/api/contacts/${uuids.Hemmelig}`).send({ is_sensitive: true }).expect(200);

  await relate(uuids.Ella as string, 'parent', kari.contactUuid);
  await relate(uuids.Ella as string, 'parent', uuids.Per as string);
  await relate(uuids.Jonas as string, 'parent', uuids.Mona as string);
  await as(kari)
    .post('/api/relationships')
    .send({ contact_uuid: uuids.Jonas, related_contact_uuid: uuids.Skjult, type: 'parent' })
    .expect(201);

  await field(uuids.Ella as string, 'phone', '111 11 111', 'Mobil');
  await field(uuids.Per as string, 'phone', '222 22 222');
  await field(uuids.Per as string, 'email', 'per@example.com');
  await field(uuids.Sofie as string, 'email', 'sofie@example.com');
  await field(uuids.Skjult as string, 'phone', '999', undefined, kari);

  await as(ola)
    .post('/api/addresses')
    .send({ contact_uuid: uuids.Ella, street: 'Fjordgata 12', postal_code: '7010', city: 'Trondheim' })
    .expect(201);
  await as(ola)
    .post('/api/addresses')
    .send({ contact_uuid: uuids.Jonas, street: 'Hyttestien 3', postal_code: '7340', city: 'Oppdal' })
    .expect(201);

  const label = (await as(ola).post('/api/labels').send({ name: 'Naboer', color: '#34C759' }).expect(201)).body;
  uuids.label = String(label.label?.id ?? label.id);
  await as(ola).post(`/api/labels/${uuids.label}/contacts`).send({ contact_uuid: uuids.Sofie }).expect(201);
  await as(ola).post(`/api/labels/${uuids.label}/contacts`).send({ contact_uuid: uuids.Jonas }).expect(201);
});

afterAll(async () => {
  await db.destroy();
});

describe('POST /api/reports/contacts: who', () => {
  it('a group includes its subgroups, unless told not to', async () => {
    expect(names((await report({ filters: [{ type: 'group', uuid: uuids.school }] })).rows)).toEqual([
      'Ella',
      'Ingrid',
      'Jonas',
      'Sofie'
    ]);
    const direct = await report({ filters: [{ type: 'group', uuid: uuids.school, subgroups: false }] });
    expect(names(direct.rows)).toEqual(['Sofie']);
    expect(direct).toMatchObject({ total: 1, truncated: false });
  });

  it('leaves out people you cannot see: private to someone else, and sensitive', async () => {
    const klasse = await report({ filters: [{ type: 'group', uuid: uuids.klasse }] });
    expect(names(klasse.rows)).toEqual(['Ella', 'Ingrid', 'Jonas']);
    const asKari = await report({ filters: [{ type: 'group', uuid: uuids.klasse }] }, kari);
    expect(names(asKari.rows)).toEqual(['Ella', 'Ingrid', 'Jonas', 'Karis egen']);
  });

  it('«not in» a group, a label, and «not» a label', async () => {
    const notIn = await report({
      filters: [
        { type: 'group', uuid: uuids.klasse, mode: 'not' },
        { type: 'name', value: 'o' }
      ]
    });
    expect(names(notIn.rows)).toEqual(expect.arrayContaining(['Mona', 'Sofie']));
    expect(names(notIn.rows)).not.toContain('Jonas');
    expect(names((await report({ filters: [{ type: 'label', id: uuids.label }] })).rows)).toEqual([
      'Jonas',
      'Sofie'
    ]);
    const notLabel = await report({
      filters: [
        { type: 'label', id: uuids.label, mode: 'not' },
        { type: 'group', uuid: uuids.klasse }
      ]
    });
    expect(names(notLabel.rows)).toEqual(['Ella', 'Ingrid']);
  });

  it('name, last name, place, birth year and month, and following', async () => {
    const run = async (filter: Record<string, unknown>) => names((await report({ filters: [filter] })).rows);
    expect(await run({ type: 'name', value: 'ell nord' })).toEqual(['Ella']);
    expect(await run({ type: 'last_name', value: 'Berg', match: 'exact' })).toEqual(['Jonas', 'Mona']);
    expect(await run({ type: 'last_name', value: 'nord' })).toEqual(['Ella', 'Per']);
    expect(await run({ type: 'city', value: 'trondheim' })).toEqual(['Ella']);
    expect(await run({ type: 'city', value: '7340' })).toEqual(['Jonas']);
    expect(await run({ type: 'birth_year', from: 2012, to: 2013 })).toEqual(['Ella', 'Jonas']);
    expect(await run({ type: 'birth_month', value: 3 })).toEqual(['Ella', 'Ingrid']);
    expect(await run({ type: 'favorite' })).toEqual(['Sofie']);
  });

  it("takes what v1's page sends: numbers as text, an empty mode, a group's name", async () => {
    const run = async (filter: Record<string, unknown>) => names((await report({ filters: [filter] })).rows);
    expect(await run({ type: 'birth_year', from: '2012', to: '' })).toEqual(['Ella', 'Jonas']);
    expect(await run({ type: 'birth_month', value: '3' })).toEqual(['Ella', 'Ingrid']);
    expect(await run({ type: 'label', id: uuids.label, mode: '' })).toEqual(['Jonas', 'Sofie']);
    expect(
      await run({ type: 'group', uuid: uuids.klasse, name: '9A', subgroups: true, mode: '' })
    ).toEqual(['Ella', 'Ingrid', 'Jonas']);
    const skipped = await report({ filters: [null, 'x', { type: 'favorite' }], columns: 'none' });
    expect(names(skipped.rows)).toEqual(['Sofie']);
  });

  it('has or lacks a field or a relation', async () => {
    const inClass = { type: 'group', uuid: uuids.klasse };
    const run = async (filter: Record<string, unknown>) =>
      names((await report({ filters: [inClass, filter] })).rows);
    expect(await run({ type: 'field', field: 'phone' })).toEqual(['Ella']);
    expect(await run({ type: 'field', field: 'phone', mode: 'missing' })).toEqual(['Ingrid', 'Jonas']);
    expect(await run({ type: 'field', field: 'birthday', mode: 'missing' })).toEqual(['Jonas']);
    expect(await run({ type: 'field', field: 'address' })).toEqual(['Ella', 'Jonas']);
    expect(await run({ type: 'relation', role: 'parent' })).toEqual(['Ella', 'Jonas']);
    expect(await run({ type: 'relation', role: 'parent', mode: 'missing' })).toEqual(['Ingrid']);
    expect(names((await report({ filters: [{ type: 'relation', role: 'child' }] })).rows)).toEqual([
      'Kari',
      'Mona',
      'Per'
    ]);
  });

  it('says no to what it does not know', async () => {
    await report({ filters: [{ type: 'sql', value: '1=1' }] }, ola, 400);
    await report({ columns: [{ type: 'password' }] }, ola, 400);
    await report({ filters: [{ type: 'group', uuid: 'nope' }] }, ola, 400);
  });
});

describe('POST /api/reports/contacts: columns', () => {
  it('own fields, address, groups and labels', async () => {
    const { rows } = await report({
      filters: [{ type: 'group', uuid: uuids.school }],
      columns: [
        { type: 'birthday' },
        { type: 'field', field: 'phone' },
        { type: 'field', field: 'email' },
        { type: 'address' },
        { type: 'groups' },
        { type: 'labels' }
      ]
    });
    const by = (name: string) => rows.find((r) => r.first_name === name);
    expect(by('Ella')).toMatchObject({
      birth_day: 14,
      birth_month: 3,
      birth_year: 2012,
      fields: { phone: [{ id: expect.any(Number), value: '111 11 111', label: 'Mobil', protocol: 'tel:' }] },
      address: { street: 'Fjordgata 12', postal_code: '7010', city: 'Trondheim' },
      groups: [{ uuid: uuids.klasse, name: '9A' }],
      labels: []
    });
    expect(by('Sofie')).toMatchObject({
      is_favorite: true,
      fields: { email: [{ value: 'sofie@example.com' }] },
      address: null,
      groups: [{ uuid: uuids.school, name: 'Lilleby skole' }],
      labels: [{ name: 'Naboer' }]
    });
    expect(by('Ingrid')?.fields).toEqual({});
  });

  it('related people with their fields, and only those you can see', async () => {
    const { rows } = await report({
      filters: [{ type: 'group', uuid: uuids.klasse }],
      columns: [{ type: 'relation', role: 'parent', fields: ['phone', 'email'] }]
    });
    const by = (name: string) => rows.find((r) => r.first_name === name);
    const parents = (name: string) =>
      (by(name)?.relations?.parent ?? []).map((p) => [p.first_name, p.fields]).sort();
    expect(parents('Ella')).toEqual([
      ['Kari', {}],
      [
        'Per',
        {
          phone: [expect.objectContaining({ value: '222 22 222' })],
          email: [expect.objectContaining({ value: 'per@example.com' })]
        }
      ]
    ]);
    // Kari's private «Skjult» is Jonas' parent too, but Ola cannot see her
    expect(parents('Jonas')).toEqual([['Mona', {}]]);
    expect(by('Ingrid')?.relations).toEqual({ parent: [] });
    expect(by('Ella')).not.toHaveProperty('address');
  });
});
