// GET /api/contacts/directory: the contract, and the rules that matter for who
// sees whom (closeness itself is unit tested in test/unit/closeness.test.ts).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContactDirectory,
  ContextLine,
  DirectoryGroup,
  DirectoryPerson
} from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
const uuids: Record<string, string> = {};

async function person(by: Member, first_name: string, extra: Record<string, unknown> = {}) {
  const res = await as(by).post('/api/contacts').send({ first_name, ...extra }).expect(201);
  uuids[first_name] = res.body.contact.uuid as string;
  return uuids[first_name];
}

async function relate(contact: string, type: string, related: string) {
  const types = (await as(ola).get('/api/relationships/types').expect(200)).body.types as {
    id: number;
    name: string;
  }[];
  const id = types.find((t) => t.name === type)?.id;
  await as(ola)
    .post('/api/relationships')
    .send({ contact_uuid: contact, related_contact_uuid: related, relationship_type_id: id })
    .expect(201);
}

const strict = ContactDirectory.extend({
  people: DirectoryPerson.strict().array(),
  groups: DirectoryGroup.strict().array()
}).strict();

/** Each context variant strictly, so a field the API adds but the contract lacks fails. */
function strictContext(raw: unknown) {
  if (raw === null) return;
  const kind = (raw as { kind: string }).kind;
  const option = ContextLine.options.find((o) => o.shape.kind.value === kind);
  expect(option, `context kind ${kind}`).toBeDefined();
  option?.strict().parse(raw);
}

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
  // Ola's spouse is Kari (her own contact); Kari's mother; a colleague with a group.
  await relate(ola.contactUuid, 'spouse', kari.contactUuid);
  await relate(kari.contactUuid, 'parent', await person(ola, 'Gerd'));
  await relate(ola.contactUuid, 'colleague', await person(ola, 'Lise', { how_we_met: 'Jobben' }));
  const group = await as(ola).post('/api/companies').send({ name: 'Fosen IKT', type: 'company' }).expect(201);
  uuids.group = group.body.company.uuid as string;
  await as(ola)
    .post(`/api/companies/${uuids.group}/employees`)
    .send({ contact_uuid: uuids.Lise, title: 'Prosjektleder' })
    .expect(201);
  await person(ola, 'Mona', { is_favorite: true, how_we_met: 'Naboen i Fjordgata\nFlyttet hit i 2019' });
  const label = await as(ola).post('/api/labels').send({ name: 'Nabo', color: '#3366cc' }).expect(201);
  uuids.label = String(label.body.label?.id ?? label.body.id);
  await as(ola).post(`/api/labels/${uuids.label}/contacts`).send({ contact_uuid: uuids.Mona }).expect(201);
  await person(ola, 'Hemmelig', { is_sensitive: true });
  await person(kari, 'Karis egen', { visibility: 'private' });
  await as(ola)
    .post('/api/posts')
    .send({ body: 'Middag med Gerd', contact_uuids: [uuids.Gerd], post_date: '2026-11-20' })
    .expect(201);
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/contacts/directory', () => {
  it('matches the contract and leaves yourself out', async () => {
    const res = await as(ola).get('/api/contacts/directory').expect(200);
    const dir = strict.parse(res.body);
    for (const p of res.body.people as { context: unknown }[]) strictContext(p.context);
    expect(dir.self_uuid).toBe(ola.contactUuid);
    expect(dir.people.map((p) => p.uuid)).not.toContain(ola.contactUuid);
  });

  it('marks family, following and how you know each other', async () => {
    const dir = ContactDirectory.parse((await as(ola).get('/api/contacts/directory')).body);
    const by = (name: string) => dir.people.find((p) => p.first_name === name);

    expect(by('Kari')).toMatchObject({
      family: true,
      context: { kind: 'relation', type: 'spouse' }
    });
    expect(by('Gerd')).toMatchObject({
      family: true,
      followed: false,
      context: { kind: 'via', type: 'parent', person: { uuid: kari.contactUuid }, group: null }
    });
    expect(by('Gerd')?.last_mentioned_at).toMatch(/^2026-11-(19|20)/);
    expect(by('Lise')).toMatchObject({
      family: false,
      context: { kind: 'relation', type: 'colleague' },
      groups: [uuids.group],
      has_how_we_met: true
    });
    expect(by('Mona')).toMatchObject({
      is_favorite: true,
      followed: true,
      family: false,
      context: { kind: 'note', text: 'Naboen i Fjordgata' }
    });
    expect(dir.groups).toEqual([
      { uuid: uuids.group, name: 'Fosen IKT', type: 'company', is_followed: false, logo: null }
    ]);
  });

  it('marks a pet (it has an owner), and not the owner', async () => {
    const pet = await person(ola, 'Pusur');
    await relate(pet, 'owner', ola.contactUuid);
    const dir = ContactDirectory.parse((await as(ola).get('/api/contacts/directory')).body);
    expect(dir.people.find((p) => p.first_name === 'Pusur')?.pet).toBe(true);
    expect(dir.people.find((p) => p.first_name === 'Kari')?.pet).toBeUndefined();
  });

  it('lists labels, and which people have them', async () => {
    const dir = ContactDirectory.parse((await as(ola).get('/api/contacts/directory')).body);
    expect(dir.labels).toEqual([expect.objectContaining({ id: Number(uuids.label), name: 'Nabo' })]);
    expect(dir.people.find((p) => p.first_name === 'Mona')?.labels).toEqual([Number(uuids.label)]);
    expect(dir.people.find((p) => p.first_name === 'Lise')?.labels).toEqual([]);
  });

  it('hides sensitive people and other members’ private ones', async () => {
    const names = (await as(ola).get('/api/contacts/directory')).body.people.map(
      (p: { first_name: string }) => p.first_name
    );
    expect(names).not.toContain('Hemmelig');
    expect(names).not.toContain('Karis egen');

    const karis = (await as(kari).get('/api/contacts/directory')).body.people.map(
      (p: { first_name: string }) => p.first_name
    );
    expect(karis).toContain('Karis egen');
    // From Kari's side, Ola is her spouse and Gerd her parent.
    const gerd = (await as(kari).get('/api/contacts/directory')).body.people.find(
      (p: { first_name: string }) => p.first_name === 'Gerd'
    );
    expect(gerd.context).toEqual({ kind: 'relation', type: 'parent' });
  });

  it('says whom you tag, and who lives with you or is one family step away (for «@»)', async () => {
    // Ola lives with Mona; Kari is his spouse, Gerd her mother (two steps from him)
    const address = (
      await as(ola)
        .post('/api/addresses')
        .send({ contact_uuid: ola.contactUuid, street: 'Fjordgata 12', postal_code: '7010', city: 'Trondheim' })
        .expect(201)
    ).body.address.id as number;
    await as(ola).post('/api/addresses/link').send({ contact_uuid: uuids.Mona, address_id: address }).expect(201);
    await as(ola)
      .post('/api/posts')
      .send({ body: 'Tur med Lise og Gerd', contact_uuids: [uuids.Lise, uuids.Gerd] })
      .expect(201);
    const of = async (who: Member) => {
      const dir = ContactDirectory.parse((await as(who).get('/api/contacts/directory')).body);
      return (name: string) => dir.people.find((p) => p.first_name === name);
    };

    const olas = await of(ola);
    expect(olas('Gerd')).toMatchObject({ tagged_by_me: 2, inner: false });
    expect(olas('Gerd')?.tagged_by_me_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(olas('Lise')).toMatchObject({ tagged_by_me: 1, inner: false });
    expect(olas('Kari')).toMatchObject({ tagged_by_me: 0, tagged_by_me_at: null, inner: true });
    expect(olas('Mona')).toMatchObject({ tagged_by_me: 0, inner: true });
    // Kari wrote none of the posts, and Mona does not live with her
    const karis = await of(kari);
    expect(karis('Gerd')).toMatchObject({ tagged_by_me: 0, inner: true });
    expect(karis('Mona')).toMatchObject({ inner: false });
  });

  it('says when each person was added, and when you (not the others) last opened their page', async () => {
    await as(ola).get(`/api/contacts/${uuids.Mona}/profile`).expect(200);
    await settle(200);
    const of = async (who: Member, name: string) =>
      ContactDirectory.parse((await as(who).get('/api/contacts/directory')).body).people.find(
        (p) => p.first_name === name
      );
    const mona = await of(ola, 'Mona');
    expect(mona?.added_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(mona?.viewed_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await of(ola, 'Lise'))?.viewed_at).toBeNull();
    expect((await of(kari, 'Mona'))?.viewed_at).toBeNull();
  });
});
