// GET /api/contacts/:uuid (v1's person page) as it is, before its queries move into
// domain/contacts (plan, phase 3). Strict: a field added or lost fails here.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContactAddress,
  ContactDetail,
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
  hidden = await create({ first_name: 'Skjult', is_sensitive: true });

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
