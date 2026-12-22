// Writing people, contact fields, relationships and addresses. v1's routes call
// domain/contacts, domain/relationships and domain/addresses, so these tests
// cover what v1 relies on and the rules v2 adds: input is parsed with the
// contracts, people you cannot see cannot be changed or linked, the same two
// people get one relationship, and each write sends one typed event (never
// also the coarse v1.changed).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ContactField, ContactProfile, ContactSaved, RelationshipGraph } from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
let tenantId: number;
const heard: AppEvent[] = [];
let stopListening: () => void;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  tenantId = family.tenantId;
  stopListening = on('*', (event) => {
    if (event.tenantId === tenantId) heard.push(event);
  });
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

async function person(body: object, who = ola): Promise<string> {
  return (await as(who).post('/api/contacts').send(body).expect(201)).body.contact.uuid as string;
}

async function profile(uuid: string) {
  return ContactProfile.parse((await as(ola).get(`/api/contacts/${uuid}/profile`).expect(200)).body);
}

describe('people', () => {
  it('POST trims, turns empty text into nothing, reads numbers from text, and announces the person', async () => {
    let res!: { status: number; body: { contact: Record<string, unknown> } };
    const events = await eventsOf(async () => {
      res = await as(ola)
        .post('/api/contacts')
        .send({ first_name: '  Ella ', last_name: '', birth_day: '2', birth_month: 4, birth_year: 2018 });
    });
    expect(res.status).toBe(201);
    expect(res.body.contact).toMatchObject({
      first_name: 'Ella',
      last_name: null,
      birth_day: 2,
      birth_month: 4,
      birth_year: 2018,
      is_favorite: false,
      visibility: 'shared'
    });
    expect(events).toEqual([{ type: 'contact.created', uuid: res.body.contact.uuid }]);
  });

  it('POST without a first name is a 400 that names the field', async () => {
    const res = await as(ola).post('/api/contacts').send({ last_name: 'Nordby' }).expect(400);
    expect(res.body).toMatchObject({ code: 'validation', fields: { first_name: expect.any(String) } });
    expect(res.body.error).toContain('first_name');
  });

  it('PUT changes only what is sent and answers in the contract', async () => {
    const uuid = await person({ first_name: 'Jonas', notes: 'Gammelt notat' });
    let body!: unknown;
    const events = await eventsOf(async () => {
      body = (await as(ola).put(`/api/contacts/${uuid}`).send({ nickname: ' Jonte ', notes: null }).expect(200))
        .body.contact;
    });
    expect(ContactSaved.strict().parse(body)).toMatchObject({ first_name: 'Jonas', nickname: 'Jonte', notes: null });
    expect(events).toEqual([{ type: 'contact.updated', uuid }]);
  });

  it('PUT with is_favorite, as «Følg» sends it', async () => {
    const uuid = await person({ first_name: 'Marte' });
    const res = await as(kari).put(`/api/contacts/${uuid}`).send({ is_favorite: true }).expect(200);
    expect(res.body.contact.is_favorite).toBe(true);
  });

  it('refuses a month that does not exist', async () => {
    const uuid = await person({ first_name: 'Feil' });
    const res = await as(ola).put(`/api/contacts/${uuid}`).send({ birth_month: 13 }).expect(400);
    expect(res.body.fields).toHaveProperty('birth_month');
  });

  it('is a 404 for someone else’s private person', async () => {
    const secret = await person({ first_name: 'Hemmelig', visibility: 'private' }, kari);
    const res = await as(ola).put(`/api/contacts/${secret}`).send({ notes: 'x' }).expect(404);
    expect(res.body.error).toBe('Contact not found');
  });

  it('treats visibility "family" like shared, as v1 does', async () => {
    const uuid = await person({ first_name: 'Familiesynlig', visibility: 'family' }, kari);
    await as(ola).put(`/api/contacts/${uuid}`).send({ nickname: 'F' }).expect(200);
    const directory = (await as(ola).get('/api/contacts/directory').expect(200)).body.people as { uuid: string }[];
    expect(directory.map((p) => p.uuid)).toContain(uuid);
  });
});

describe('contact fields', () => {
  it('adds, changes and removes a phone number, announcing each change', async () => {
    const uuid = await person({ first_name: 'Telefon' });
    const types = (await as(ola).get('/api/contacts/field-types/list').expect(200)).body.types as {
      id: number;
      name: string;
    }[];
    const phone = types.find((t) => t.name === 'phone')!.id;

    let field!: ContactField;
    const added = await eventsOf(async () => {
      const res = await as(ola).post(`/api/contacts/${uuid}/fields`).send({ field_type_id: phone, value: ' 912 34 567 ' });
      expect(res.status).toBe(201);
      field = ContactField.strict().parse(res.body.field);
    });
    expect(field).toMatchObject({ value: '912 34 567', label: null, type: 'phone', protocol: 'tel:' });
    expect(added).toEqual([{ type: 'contact.updated', uuid }]);

    const changed = await as(ola)
      .put(`/api/contacts/${uuid}/fields/${field.id}`)
      .send({ label: 'Jobb' })
      .expect(200);
    expect(changed.body.field).toMatchObject({ value: '912 34 567', label: 'Jobb' });

    await as(ola).delete(`/api/contacts/${uuid}/fields/${field.id}`).expect(200);
    const gone = await as(ola).delete(`/api/contacts/${uuid}/fields/${field.id}`).expect(404);
    expect(gone.body.error).toBe('Field not found');
  });

  it('refuses a field type that does not exist', async () => {
    const uuid = await person({ first_name: 'Felt' });
    const res = await as(ola).post(`/api/contacts/${uuid}/fields`).send({ field_type_id: 99999, value: 'x' }).expect(400);
    expect(res.body.error).toBe('Invalid field type');
  });
});

describe('relationships', () => {
  async function typeId(name: string) {
    const types = (await as(ola).get('/api/relationships/types').expect(200)).body.types as {
      id: number;
      name: string;
    }[];
    return types.find((t) => t.name === name)!.id;
  }

  it('v1 adds by type id, v2 by name, and the person page shows both', async () => {
    const child = await person({ first_name: 'Barn' });
    const mother = await person({ first_name: 'Mor' });
    const father = await person({ first_name: 'Far' });
    await as(ola)
      .post('/api/relationships')
      .send({ contact_uuid: child, related_contact_uuid: mother, relationship_type_id: await typeId('parent') })
      .expect(201);
    const events = await eventsOf(() =>
      as(ola)
        .post('/api/relationships')
        .send({ contact_uuid: child, related_contact_uuid: father, type: 'parent' })
        .expect(201)
    );
    expect(events).toEqual([{ type: 'relationship.changed', uuids: [child, father] }]);

    const parents = (await profile(child)).relations.map((r) => [r.person.first_name, r.type]);
    expect(parents).toEqual(expect.arrayContaining([['Mor', 'parent'], ['Far', 'parent']]));
    expect((await profile(father)).relations.map((r) => [r.person.first_name, r.type])).toEqual([['Barn', 'child']]);
  });

  it('gives the same two people one relationship, whichever way it is asked', async () => {
    const a = await person({ first_name: 'A' });
    const b = await person({ first_name: 'B' });
    await as(ola).post('/api/relationships').send({ contact_uuid: a, related_contact_uuid: b, type: 'sibling' }).expect(201);
    const res = await as(ola)
      .post('/api/relationships')
      .send({ contact_uuid: b, related_contact_uuid: a, type: 'friend' })
      .expect(409);
    expect(res.body.error).toBe('Relationship already exists');
  });

  it('refuses yourself, unknown types and a missing type', async () => {
    const a = await person({ first_name: 'Selv' });
    const b = await person({ first_name: 'Annen' });
    const send = (body: object) => as(ola).post('/api/relationships').send(body);
    expect((await send({ contact_uuid: a, related_contact_uuid: a, type: 'friend' })).status).toBe(400);
    expect((await send({ contact_uuid: a, related_contact_uuid: b, type: 'nemesis' })).body.error).toBe(
      'Invalid relationship type'
    );
    expect((await send({ contact_uuid: a, related_contact_uuid: b })).body).toMatchObject({
      code: 'validation',
      fields: { type: expect.any(String) }
    });
  });

  it('cannot link someone else’s private person', async () => {
    const mine = await person({ first_name: 'Min' });
    const theirs = await person({ first_name: 'Deres', visibility: 'private' }, kari);
    await as(ola)
      .post('/api/relationships')
      .send({ contact_uuid: mine, related_contact_uuid: theirs, type: 'friend' })
      .expect(404);
  });

  it('turns around, changes type and is removed', async () => {
    const child = await person({ first_name: 'Snudd' });
    const parent = await person({ first_name: 'Forelder' });
    // Wrong way: the child as the parent's parent.
    await as(ola)
      .post('/api/relationships')
      .send({ contact_uuid: parent, related_contact_uuid: child, type: 'parent' })
      .expect(201);
    const id = (await profile(child)).relations[0]!.relationship_id;

    await as(ola).put(`/api/relationships/${id}`).send({ swap: true }).expect(200);
    expect((await profile(child)).relations.map((r) => r.type)).toEqual(['parent']);

    await as(ola).put(`/api/relationships/${id}`).send({ type: 'stepparent' }).expect(200);
    expect((await profile(child)).relations.map((r) => r.type)).toEqual(['stepparent']);

    const events = await eventsOf(() => as(ola).delete(`/api/relationships/${id}`).expect(200));
    expect(events).toEqual([{ type: 'relationship.changed', uuids: [child, parent] }]);
    await as(ola).delete(`/api/relationships/${id}`).expect(404);
  });
});

describe('addresses', () => {
  it('adds, changes, shares, moves out and back in, and removes', async () => {
    const ella = await person({ first_name: 'Adresse' });
    const jakob = await person({ first_name: 'Samboer' });

    let address!: { id: number; street: string; latitude: null };
    const added = await eventsOf(async () => {
      address = (
        await as(ola)
          .post('/api/addresses')
          .send({ contact_uuid: ella, street: ' Fjordgata 12 ', postal_code: '7010', city: 'Trondheim' })
          .expect(201)
      ).body.address;
    });
    // Geocoding is off in the tests.
    expect(address).toEqual({
      id: expect.any(Number),
      street: 'Fjordgata 12',
      city: 'Trondheim',
      postal_code: '7010',
      latitude: null,
      longitude: null
    });
    expect(added).toEqual([{ type: 'address.changed', addressId: address.id, uuids: [ella] }]);

    await as(ola).put(`/api/addresses/${address.id}`).send({ street: 'Fjordgata 14' }).expect(200);
    expect((await profile(ella)).addresses.map((a) => a.street)).toEqual(['Fjordgata 14']);

    await as(ola).post('/api/addresses/link').send({ contact_uuid: jakob, address_id: address.id }).expect(201);
    await as(ola).post('/api/addresses/link').send({ contact_uuid: jakob, address_id: address.id }).expect(409);
    expect((await profile(ella)).household.map((h) => h.first_name)).toEqual(['Samboer']);

    const out = `/api/addresses/contact/${jakob}/${address.id}`;
    await as(ola).patch(`${out}/move-out`).send({ moved_out_at: '2026-11-01' }).expect(200);
    expect((await as(ola).patch(`${out}/move-out`).send({})).body.error).toBe('Link not found or already moved out');
    expect((await profile(ella)).household).toEqual([]);
    await as(ola).patch(`${out}/move-in`).send({}).expect(200);

    await as(ola).delete(out).expect(200);
    await as(ola).delete(out).expect(404);
  });

  it('keeps one main home, ends a stay with history, and lists current (primary first) before earlier', async () => {
    const elise = await person({ first_name: 'Hovedadresse' });
    const add = async (street: string, extra: object = {}) =>
      (await as(ola).post('/api/addresses').send({ contact_uuid: elise, street, ...extra }).expect(201)).body
        .address.id as number;
    const leksvik = await add('Leksvik 1');
    const stadsbygd = await add('Stadsbygd 2', { moved_in_at: '2025-06-01' });
    const hytte = await add('Fjellet 3', { label: 'Hytte', is_primary: false });

    let addresses = (await profile(elise)).addresses;
    // The newest primary one is the only primary; the cabin is a second home
    expect(addresses.map((a) => [a.street, a.is_primary ? 1 : 0, a.label])).toEqual([
      ['Stadsbygd 2', 1, 'Home'],
      ['Fjellet 3', 0, 'Hytte'],
      ['Leksvik 1', 0, 'Home']
    ]);
    const stay = (id: number) => addresses.find((a) => a.address_id === id)!.link_id;
    expect(addresses.find((a) => a.address_id === stadsbygd)!.moved_in_at).toMatch(/^2025-06-0/);

    // Leksvik becomes the main home again, then it is ended: kept as an earlier address
    await as(ola).patch(`/api/addresses/residents/${stay(leksvik)}`).send({ is_primary: true }).expect(200);
    addresses = (await profile(elise)).addresses;
    expect(addresses.filter((a) => a.is_primary).map((a) => a.street)).toEqual(['Leksvik 1']);
    await as(ola).patch(`/api/addresses/residents/${stay(leksvik)}`).send({ moved_out_at: '2026-12-01' }).expect(200);
    // An earlier address cannot be the main home
    const refused = await as(ola).patch(`/api/addresses/residents/${stay(leksvik)}`).send({ is_primary: true });
    expect(refused.status).toBe(400);
    await as(ola).patch(`/api/addresses/residents/${stay(stadsbygd)}`).send({ is_primary: true, label: null }).expect(200);

    addresses = (await profile(elise)).addresses;
    expect(addresses.map((a) => [a.street, a.is_primary ? 1 : 0, a.moved_out_at ? 'ended' : 'now'])).toEqual([
      ['Stadsbygd 2', 1, 'now'],
      ['Fjellet 3', 0, 'now'],
      ['Leksvik 1', 0, 'ended']
    ]);
    expect(addresses[0]!.label).toBeNull();
    expect(addresses.every((a) => Number.isInteger(a.link_id))).toBe(true);
    expect(hytte).toBeGreaterThan(0);
  });

  it('needs a street', async () => {
    const uuid = await person({ first_name: 'Gate' });
    const res = await as(ola).post('/api/addresses').send({ contact_uuid: uuid, city: 'Trondheim' }).expect(400);
    expect(res.body.fields).toHaveProperty('street');
  });
});

describe('GET /api/relationships/graph', () => {
  it('sends everyone you can see, yourself included, and the relationships between them', async () => {
    const child = await person({ first_name: 'Grafbarn', birth_year: 2018 });
    await as(ola)
      .post('/api/relationships')
      .send({ contact_uuid: child, related_contact_uuid: ola.contactUuid, type: 'parent' })
      .expect(201);
    const secret = await person({ first_name: 'Grafhemmelig', visibility: 'private' }, kari);
    await as(kari)
      .post('/api/relationships')
      .send({ contact_uuid: child, related_contact_uuid: secret, type: 'friend' })
      .expect(201);

    const graph = RelationshipGraph.strict().parse((await as(ola).get('/api/relationships/graph').expect(200)).body);
    expect(graph.self_uuid).toBe(ola.contactUuid);
    const uuids = graph.people.map((p) => p.uuid);
    expect(uuids).toContain(ola.contactUuid);
    expect(uuids).not.toContain(secret);
    expect(graph.people.find((p) => p.uuid === child)).toEqual({
      uuid: child,
      first_name: 'Grafbarn',
      last_name: null,
      avatar: null,
      birth_year: 2018,
      deceased: false,
      death_year: null
    });
    const mine = graph.relationships.filter((r) => r.a === child);
    expect(mine).toEqual([
      { id: expect.any(Number), a: child, b: ola.contactUuid, type: 'parent', category: 'family', ended: false, mine: true }
    ]);
  });
});
