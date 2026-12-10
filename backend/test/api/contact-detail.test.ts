// GET /api/contacts/:uuid (v1's person page) as it is, before its queries move into
// domain/contacts (plan, phase 3). Strict: a field added or lost fails here.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContactAddress,
  ContactDetail,
  ContactProfile,
  ContextLine,
  ProfileLabel,
  ProfileLifeEvent,
  ProfilePhoto,
  ProfilePost,
  ProfileRelation,
  ProfileReminder,
  ContactField,
  ContactGroupLink,
  ContactLabel,
  ContactPhoto,
  ContactRelationship,
  HouseholdMember
} from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
let jonas: string;
let mia: string;
let hidden: string;
let lise: string;

const strict = ContactDetail.extend({
  contact: ContactDetail.shape.contact
    .extend({
      photos: ContactPhoto.strict().array(),
      fields: ContactField.strict().array(),
      labels: ContactLabel.strict().array(),
      relationships: ContactRelationship.strict().array(),
      addresses: ContactAddress.strict().array(),
      household: HouseholdMember.strict().array(),
      companies: ContactGroupLink.strict().array()
    })
    .strict()
}).strict();

async function typeId(name: string) {
  const types = (await as(ola).get('/api/relationships/types')).body.types as { id: number; name: string }[];
  return types.find((t) => t.name === name)?.id;
}

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
  const create = async (body: object) =>
    (await as(ola).post('/api/contacts').send(body).expect(201)).body.contact.uuid as string;
  jonas = await create({
    first_name: 'Jonas',
    last_name: 'Nordby',
    nickname: 'Jonte',
    birth_day: 14,
    birth_month: 3,
    birth_year: 2017,
    how_we_met: 'Nevø',
    notes: 'Allergisk mot nøtter'
  });
  mia = await create({ first_name: 'Mia' });
  hidden = await create({ first_name: 'Skjult' });

  // Jonas is Ola's child (row Jonas → Ola, parent: Ola is Jonas' parent), Mia is his sibling,
  // and a sensitive person is his friend.
  for (const [contact, type, related] of [
    [jonas, 'parent', ola.contactUuid],
    [jonas, 'sibling', mia],
    [jonas, 'friend', hidden]
  ] as const) {
    await as(ola)
      .post('/api/relationships')
      .send({ contact_uuid: contact, related_contact_uuid: related, relationship_type_id: await typeId(type) })
      .expect(201);
  }
  // Sensitive after the fact: people you cannot see cannot be linked (domain/relationships).
  await as(ola).put(`/api/contacts/${hidden}`).send({ is_sensitive: true }).expect(200);

  const fieldTypes = (await as(ola).get('/api/contacts/field-types/list')).body.types as {
    id: number;
    name: string;
  }[];
  const phone = fieldTypes.find((t) => t.name === 'phone')!;
  await as(ola)
    .post(`/api/contacts/${jonas}/fields`)
    .send({ field_type_id: phone.id, value: '912 34 567', label: 'Mobil' })
    .expect(201);

  // Jonas and Mia live at the same address.
  const address = (
    await as(ola)
      .post('/api/addresses')
      .send({ contact_uuid: jonas, street: 'Fjordgata 12', postal_code: '7010', city: 'Trondheim' })
      .expect(201)
  ).body.address.id as number;
  await as(ola).post('/api/addresses/link').send({ contact_uuid: mia, address_id: address }).expect(201);

  const label = (await as(ola).post('/api/labels').send({ name: 'Nabo' }).expect(201)).body.label;
  await as(ola).post(`/api/labels/${label.id}/contacts`).send({ contact_uuid: jonas });

  // Jonas moved with Mia, and a reminder about him: one done, one not, and a birthday one.
  const lifeTypes = (await as(ola).get('/api/life-events/types')).body.types as { id: number; name: string }[];
  await as(ola)
    .post('/api/life-events')
    .send({
      contact_uuid: jonas,
      event_type_id: lifeTypes.find((t) => t.name === 'moved')!.id,
      event_date: '2024-08-01',
      description: 'Til Trondheim',
      linked_contact_uuids: [mia]
    })
    .expect(201);
  for (const [title, done] of [
    ['Spør om skidagen', false],
    ['Kjøp gave', true]
  ] as const) {
    const { reminder } = (
      await as(ola).post('/api/reminders').send({ title, reminder_date: '2026-12-10', contact_uuid: jonas }).expect(201)
    ).body;
    if (done) await as(ola).put(`/api/reminders/${reminder.id}`).send({ is_completed: true }).expect(200);
  }
  const contactId = (await db('contacts').where({ uuid: jonas }).first('id', 'tenant_id')) as {
    id: number;
    tenant_id: number;
  };
  await db('reminders').insert({
    tenant_id: contactId.tenant_id,
    contact_id: contactId.id,
    title: 'Bursdag',
    reminder_date: '2017-03-14',
    created_by: ola.id,
    is_recurring: true,
    is_birthday: true
  });

  lise = await create({ first_name: 'Lise', how_we_met: 'Foreldremøtet i 1. klasse' });
  await as(ola)
    .post('/api/posts')
    .send({ body: 'Jonas bygde snøhule hele ettermiddagen', contact_uuids: [jonas] })
    .expect(201);

  const group = (await as(ola).post('/api/companies').send({ name: 'Lilleby skole', type: 'school' }).expect(201))
    .body.company.uuid as string;
  await as(ola).post(`/api/companies/${group}/employees`).send({ contact_uuid: jonas, title: '4A' }).expect(201);
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/contacts/:uuid', () => {
  it('sends the person with everything around them, in the contract', async () => {
    const res = await as(ola).get(`/api/contacts/${jonas}`).expect(200);
    const { contact } = strict.parse(res.body);

    expect(contact).toMatchObject({
      first_name: 'Jonas',
      nickname: 'Jonte',
      birth_year: 2017,
      how_we_met: 'Nevø',
      notes: 'Allergisk mot nøtter',
      is_favorite: false,
      is_sensitive: false,
      visibility: 'shared'
    });
    expect(contact.fields).toEqual([
      expect.objectContaining({ type: 'phone', value: '912 34 567', label: 'Mobil' })
    ]);
    expect(contact.labels.map((l) => l.name)).toEqual(['Nabo']);
    expect(contact.addresses).toEqual([
      expect.objectContaining({ street: 'Fjordgata 12', city: 'Trondheim', moved_out_at: null })
    ]);
    expect(contact.household.map((h) => h.first_name)).toEqual(['Mia']);
    expect(contact.companies).toEqual([
      expect.objectContaining({ company_name: 'Lilleby skole', title: '4A', company_type: 'school' })
    ]);
  });

  it('shows relationships from both sides and leaves out sensitive people', async () => {
    const { contact } = ContactDetail.parse((await as(ola).get(`/api/contacts/${jonas}`)).body);
    const rels = contact.relationships.map((r) => [r.first_name, r.relationship, r.is_inverse]);
    expect(rels).toEqual(
      expect.arrayContaining([
        ['Ola', 'parent', 0],
        ['Mia', 'sibling', 0]
      ])
    );
    expect(rels).toHaveLength(2);

    // From Mia's side the row points the other way.
    const fromMia = ContactDetail.parse((await as(ola).get(`/api/contacts/${mia}`)).body).contact;
    expect(fromMia.relationships.map((r) => [r.first_name, r.relationship, r.is_inverse])).toEqual([
      ['Jonas', 'sibling', 1]
    ]);
  });

  it('is the same for another member of the family, and 404 for a hidden person', async () => {
    const asKari = ContactDetail.parse((await as(kari).get(`/api/contacts/${jonas}`)).body);
    expect(asKari.contact.uuid).toBe(jonas);
    await as(ola).get(`/api/contacts/${hidden}`).expect(404);
  });
});

describe('GET /api/contacts/:uuid/profile', () => {
  const strictProfile = ContactProfile.extend({
    person: ContactProfile.shape.person.strict(),
    fields: ContactField.strict().array(),
    addresses: ContactAddress.strict().array(),
    groups: ContactGroupLink.strict().array(),
    relations: ProfileRelation.extend({ person: ProfileRelation.shape.person.strict() }).strict().array(),
    household: ContactProfile.shape.household.element.strict().array(),
    family_homes: ContactProfile.shape.family_homes.unwrap().element.strict().array(),
    recent_posts: ProfilePost.strict().array(),
    counts: ContactProfile.shape.counts.strict(),
    sections: ContactProfile.shape.sections.strict(),
    photos: ProfilePhoto.strict().array(),
    labels: ProfileLabel.strict().array(),
    life_events: ProfileLifeEvent.extend({ people: ProfileLifeEvent.shape.people.element.strict().array() })
      .strict()
      .array(),
    reminders: ProfileReminder.strict().array()
  }).strict();

  it('sends a family member with the sections that have something in them', async () => {
    const res = await as(ola).get(`/api/contacts/${jonas}/profile`).expect(200);
    const profile = strictProfile.parse(res.body);
    const context = ContextLine.options.find((o) => o.shape.kind.value === res.body.person.context.kind);
    context?.strict().parse(res.body.person.context);

    expect(profile.person).toMatchObject({
      first_name: 'Jonas',
      family: true,
      is_self: false,
      context: { kind: 'relation', type: 'child' }
    });
    expect(profile.relations.map((r) => [r.person.first_name, r.type])).toEqual([
      ['Ola', 'parent'],
      ['Mia', 'sibling']
    ]);
    expect(profile.household.map((h) => h.first_name)).toEqual(['Mia']);
    // The closest family and where they live: Ola has no address; a sibling is not offered.
    expect(profile.family_homes).toEqual([
      { uuid: ola.contactUuid, first_name: 'Ola', type: 'parent', address: null }
    ]);
    expect(profile.recent_posts).toEqual([
      expect.objectContaining({ body: 'Jonas bygde snøhule hele ettermiddagen', author: 'Ola' })
    ]);
    expect(profile.counts).toEqual({ posts: 1, photos: 0 });
    expect(profile.sections).toEqual({
      how_we_know: false,
      contact: true,
      family: true,
      timeline: true,
      notes: true,
      gifts: false
    });
    expect(profile.photos).toEqual([]);
    expect(profile.labels).toEqual([expect.objectContaining({ name: 'Nabo', category: 'group' })]);
    expect(profile.life_events).toEqual([
      expect.objectContaining({
        type: 'moved',
        date: '2024-08-01',
        description: 'Til Trondheim',
        people: [expect.objectContaining({ first_name: 'Mia' })]
      })
    ]);
    // Not the one that is done, nor the birthday (the page shows the birthday itself).
    expect(profile.reminders).toEqual([
      { id: expect.any(Number), title: 'Spør om skidagen', next_date: '2026-12-10', is_recurring: false }
    ]);
  });

  it('shows a life event on the others it is about too', async () => {
    const profile = ContactProfile.parse((await as(ola).get(`/api/contacts/${mia}/profile`)).body);
    expect(profile.life_events).toEqual([
      expect.objectContaining({ type: 'moved', people: [expect.objectContaining({ first_name: 'Jonas' })] })
    ]);
  });

  it('explains how you know an acquaintance', async () => {
    const profile = ContactProfile.parse((await as(ola).get(`/api/contacts/${lise}/profile`)).body);
    expect(profile.person.family).toBe(false);
    expect(profile.sections).toMatchObject({ how_we_know: true, family: false, contact: false });
  });

  it('is 404 for a person you may not see', async () => {
    await as(ola).get(`/api/contacts/${hidden}/profile`).expect(404);
  });
});
