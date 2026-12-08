// Groups (the tables are still called companies). v1's routes call domain/groups, so these
// tests cover what v1 relies on and what v2 adds: input is parsed with the contracts, each
// write sends one group.changed (never also v1.changed), people you cannot see cannot be
// added, «Følg» makes the members close, and v2's list and page (children with their
// parents) match the contracts strictly. Also the map's addresses, which follow visibility.
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AddressMap,
  ContactDirectory,
  GroupDirectory,
  GroupMembership,
  GroupPage,
  GroupPerson,
  GroupRef,
  GroupSummary,
  MapAddress
} from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import request from 'supertest';
import { generateAccessToken } from '../../src/utils/session.js';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
let tenantId: number;
const heard: AppEvent[] = [];
let stopListening: () => void;
const uuids: Record<string, string> = {};

async function person(first_name: string, extra: Record<string, unknown> = {}, by = ola) {
  const res = await as(by).post('/api/contacts').send({ first_name, ...extra }).expect(201);
  uuids[first_name] = res.body.contact.uuid as string;
  return uuids[first_name];
}

/** `related` is `contact`'s `type`. */
async function relate(contact: string, type: string, related: string) {
  await as(ola).post('/api/relationships').send({ contact_uuid: contact, related_contact_uuid: related, type }).expect(201);
}

async function group(name: string, type: string, extra: Record<string, unknown> = {}) {
  const res = await as(ola).post('/api/companies').send({ name, type, ...extra }).expect(201);
  return res.body.company.uuid as string;
}

async function join(groupUuid: string, contact: string, extra: Record<string, unknown> = {}) {
  const res = await as(ola)
    .post(`/api/companies/${groupUuid}/employees`)
    .send({ contact_uuid: contact, ...extra })
    .expect(201);
  return res.body.link_id as number;
}

/** The events (type and data) sent while `work` ran, the v1 bridge's included. */
async function eventsOf(work: () => Promise<unknown>) {
  heard.length = 0;
  await work();
  await settle(50);
  return heard.map((e) => ({ type: e.type, ...e.data }));
}

const strictPage = GroupPage.extend({
  group: GroupPage.shape.group
    .extend({
      path: GroupRef.strict().array(),
      children: GroupPage.shape.group.shape.children.element.strict().array()
    })
    .strict(),
  people: GroupPerson.extend({
    member: GroupMembership.extend({ group: GroupRef.strict().nullable() }).strict().nullable()
  })
    .strict()
    .array(),
  families: GroupPage.shape.families.unwrap().element.strict().array().nullable()
}).strict();

const strictDirectory = GroupDirectory.extend({
  groups: GroupSummary.extend({
    parent: GroupRef.strict().nullable(),
    yours: GroupSummary.shape.yours.element.strict().array()
  })
    .strict()
    .array()
}).strict();

async function page(uuid: string, who = ola) {
  return strictPage.parse((await as(who).get(`/api/companies/${uuid}/page`).expect(200)).body);
}

async function directory(who = ola) {
  return strictDirectory.parse((await as(who).get('/api/companies/directory').expect(200)).body);
}

const nameOf = (p: GroupPage) => (uuid: string) => p.people.find((x) => x.uuid === uuid)?.first_name;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  tenantId = family.tenantId;
  stopListening = on('*', (event) => {
    if (event.tenantId === tenantId) heard.push(event);
  });

  // Ola and Kari's daughter Ella; Sofie with her parents Marte and Thomas; a teacher.
  await person('Ella', { birth_year: 2018, birth_month: 4, birth_day: 2 });
  await relate(uuids.Ella!, 'parent', ola.contactUuid);
  await relate(uuids.Ella!, 'parent', kari.contactUuid);
  await person('Sofie', { birth_year: 2018 });
  await person('Marte');
  await person('Thomas');
  await relate(uuids.Sofie!, 'parent', uuids.Marte!);
  await relate(uuids.Sofie!, 'parent', uuids.Thomas!);
  await person('Lene', { birth_year: 1975 });
});

afterAll(async () => {
  stopListening();
  await db.destroy();
});

describe('writing groups', () => {
  it('POST trims, makes an unknown type a company as v1 did, and announces the group', async () => {
    let res!: { status: number; body: { company: { uuid: string; name: string } } };
    const events = await eventsOf(async () => {
      res = await as(ola).post('/api/companies').send({ name: '  Matklubben ', type: 'spaceship' });
    });
    expect(res.status).toBe(201);
    expect(res.body.company.name).toBe('Matklubben');
    expect(events).toEqual([{ type: 'group.changed', uuid: res.body.company.uuid }]);
    const row = await db('companies').where({ uuid: res.body.company.uuid }).first();
    expect(row.type).toBe('company');
  });

  it('POST without a name is a 400 that names the field', async () => {
    const res = await as(ola).post('/api/companies').send({ type: 'club' }).expect(400);
    expect(res.body).toMatchObject({ code: 'validation', fields: { name: expect.any(String) } });
  });

  it('PUT changes only what is sent, turns empty text into nothing, and ignores an unknown type', async () => {
    const uuid = await group('Fosen IKT', 'company', { industry: 'IT' });
    const events = await eventsOf(() =>
      as(ola).put(`/api/companies/${uuid}`).send({ notes: ' Lunsj kl. 11 ', website: '', type: 'nope' }).expect(200)
    );
    expect(events).toEqual([{ type: 'group.changed', uuid }]);
    const row = await db('companies').where({ uuid }).first();
    expect(row).toMatchObject({ notes: 'Lunsj kl. 11', website: null, industry: 'IT', type: 'company' });
  });

  it('refuses to put a group under itself or one of its subgroups, and 404s an unknown parent', async () => {
    const school = await group('Byåsen skole', 'school');
    const klass = await group('5A', 'class', { parent_uuid: school });
    const res = await as(ola).put(`/api/companies/${school}`).send({ parent_uuid: klass }).expect(400);
    expect(res.body.error).toBe('A group cannot be placed under itself or one of its subgroups');
    await as(ola).put(`/api/companies/${klass}`).send({ parent_uuid: 'nope' }).expect(404);
    // An empty parent moves it to the top.
    await as(ola).put(`/api/companies/${klass}`).send({ parent_uuid: '' }).expect(200);
    expect((await db('companies').where({ uuid: klass }).first()).parent_id).toBeNull();
  });

  it('DELETE moves subgroups up one level and removes the memberships', async () => {
    const top = await group('Idrettslaget', 'club');
    const middle = await group('Fotball', 'club', { parent_uuid: top });
    const team = await group('J2018', 'team', { parent_uuid: middle });
    await join(middle, uuids.Lene!);
    await as(ola).delete(`/api/companies/${middle}`).expect(200);
    const row = await db('companies').where({ uuid: team }).first();
    const topRow = await db('companies').where({ uuid: top }).first();
    expect(row.parent_id).toBe(topRow.id);
    await as(ola).get(`/api/companies/${middle}`).expect(404);
  });

  it('is a 404 with v1’s message for a group that is not there', async () => {
    const res = await as(ola).put('/api/companies/nope').send({ name: 'x' }).expect(404);
    expect(res.body.error).toBe('Company not found');
  });
});

describe('subgroups and the company fields (v2)', () => {
  it('makes a subgroup, lists it on the parent with its logo, and moves it out again', async () => {
    const school = await group('Haukås skole', 'school');
    const klass = await group('3B', 'class', { parent_uuid: school });
    let page = strictPage.parse((await as(ola).get(`/api/companies/${school}/page`)).body);
    expect(page.group.children).toEqual([{ uuid: klass, name: '3B', type: 'class', logo: null, member_count: 0 }]);
    expect(strictPage.parse((await as(ola).get(`/api/companies/${klass}/page`)).body).group.path).toEqual([
      { uuid: school, name: 'Haukås skole' }
    ]);
    // «Flytt ut av Haukås skole»: up one level, here to the top.
    await as(ola).put(`/api/companies/${klass}`).send({ parent_uuid: null }).expect(200);
    page = strictPage.parse((await as(ola).get(`/api/companies/${school}/page`)).body);
    expect(page.group.children).toEqual([]);
  });

  it('keeps org number, industry and address; a new address is looked up, v1’s coordinates are kept', async () => {
    const uuid = await group('Fosen Utvikling AS', 'company', { org_number: '912345678', address: 'Kråkvågveien 1, 7100 Rissa' });
    const events = await eventsOf(() =>
      as(ola)
        .put(`/api/companies/${uuid}`)
        .send({ industry: 'Programmering', phone: '72 00 00 00', email: 'post@fosen.no', address: 'Rådhusveien 3, 7100 Rissa' })
        .expect(200)
    );
    expect(events).toEqual([{ type: 'group.changed', uuid }]);
    const page = strictPage.parse((await as(ola).get(`/api/companies/${uuid}/page`)).body);
    // GEOCODING=off in the tests: an address that is not found has no pin.
    expect(page.group).toMatchObject({
      org_number: '912345678',
      industry: 'Programmering',
      phone: '72 00 00 00',
      email: 'post@fosen.no',
      address: 'Rådhusveien 3, 7100 Rissa',
      latitude: null,
      longitude: null
    });
    // v1 geocodes in the browser and sends what it found
    await as(ola)
      .put(`/api/companies/${uuid}`)
      .send({ address: 'Storgata 1, 7100 Rissa', latitude: 63.58, longitude: 9.97 })
      .expect(200);
    expect(strictPage.parse((await as(ola).get(`/api/companies/${uuid}/page`)).body).group).toMatchObject({
      latitude: 63.58,
      longitude: 9.97
    });
  });

  it('looks up only a real org number in Brønnøysund (nothing is sent for a bad one)', async () => {
    const res = await as(ola).get('/api/companies/brreg/12345').expect(400);
    expect(res.body.error).toBe('Invalid org number (must be 9 digits)');
  });
});

describe('members', () => {
  it('adds, changes and removes a member, and refuses the same member twice', async () => {
    const uuid = await group('Korpset', 'association');
    let linkId!: number;
    const added = await eventsOf(async () => {
      linkId = await join(uuid, uuids.Marte!, { title: ' Dirigent ', start_date: '2024-08-15' });
    });
    expect(added).toEqual([{ type: 'group.changed', uuid }]);
    const again = await as(ola).post(`/api/companies/${uuid}/employees`).send({ contact_uuid: uuids.Marte }).expect(409);
    expect(again.body.error).toBe('Already a member');

    await as(ola).put(`/api/companies/employees/${linkId}`).send({ title: '' }).expect(200);
    expect((await db('contact_companies').where({ id: linkId }).first()).title).toBeNull();

    // A past membership (with an end date) is allowed next to the current one.
    await join(uuid, uuids.Marte!, { start_date: '2020-01-01', end_date: '2021-06-01' });

    await as(ola).delete(`/api/companies/employees/${linkId}`).expect(200);
    const gone = await as(ola).delete(`/api/companies/employees/${linkId}`).expect(404);
    expect(gone.body.error).toBe('Link not found');
  });

  it('cannot add someone the caller cannot see', async () => {
    const uuid = await group('Hemmelig klubb', 'club');
    const secret = await person('Karis hemmelige', { visibility: 'private' }, kari);
    const res = await as(ola).post(`/api/companies/${uuid}/employees`).send({ contact_uuid: secret }).expect(404);
    expect(res.body.error).toBe('Contact not found');
  });

  it('a bad date is a 400 that names the field', async () => {
    const uuid = await group('Datoklubben', 'club');
    const res = await as(ola)
      .post(`/api/companies/${uuid}/employees`)
      .send({ contact_uuid: uuids.Lene, start_date: '15.08.2024' })
      .expect(400);
    expect(res.body.fields).toHaveProperty('start_date');
  });
});

describe('photos and logo', () => {
  const png = () => sharp({ create: { width: 8, height: 8, channels: 3, background: '#88aacc' } }).png().toBuffer();

  it('uploads a logo and photos, picks a primary photo and removes one, announcing each', async () => {
    const uuid = await group('Fotoklubben', 'club');
    const logo = await as(ola).post(`/api/companies/${uuid}/logo`).attach('logo', await png(), 'logo.png').expect(200);
    expect(logo.body.logo_path).toContain(`companies/${uuid}`);

    let photoId!: number;
    const events = await eventsOf(async () => {
      const res = await as(ola)
        .post(`/api/companies/${uuid}/photos`)
        .field('caption', ' Sommeravslutning ')
        .attach('photo', await png(), 'p.png')
        .expect(201);
      photoId = res.body.id as number;
      expect(res.body.thumbnail_path).toBeTruthy();
    });
    expect(events).toEqual([{ type: 'group.changed', uuid }]);
    expect((await db('company_photos').where({ id: photoId }).first()).caption).toBe('Sommeravslutning');

    await as(ola).put(`/api/companies/photos/${photoId}/primary`).expect(200);
    expect((await db('company_photos').where({ id: photoId }).first()).is_primary).toBe(1);
    await as(ola).delete(`/api/companies/photos/${photoId}`).expect(200);
    await as(ola).delete(`/api/companies/photos/${photoId}`).expect(404);
  });
});

describe('a label becomes a group', () => {
  it('makes the group with the label’s people as members, and removes the label when asked', async () => {
    const [labelId] = (await db('labels').insert({ tenant_id: tenantId, name: 'Nabolaget' })) as [number];
    const lene = await db('contacts').where({ uuid: uuids.Lene }).first('id');
    await db('contact_labels').insert({ contact_id: lene.id, label_id: labelId });
    const res = await as(ola)
      .post('/api/companies/import-from-label')
      .send({ label_id: labelId, type: 'other', delete_label: true })
      .expect(201);
    expect(res.body).toMatchObject({ name: 'Nabolaget', member_count: 1 });
    expect(await db('labels').where({ id: labelId }).first()).toBeUndefined();
    const p = await page(res.body.uuid as string);
    expect(p.people.map((x) => x.first_name)).toEqual(['Lene']);
  });
});

describe('v2: the group page', () => {
  let school: string;
  let klass: string;
  let teacherLink: number;

  beforeAll(async () => {
    school = await group('Lilleby skole', 'school');
    klass = await group('3B', 'class', { parent_uuid: school, notes: 'Bursdager: hele klassen.' });
    await join(klass, uuids.Ella!);
    await join(klass, uuids.Sofie!);
    await join(klass, uuids.Thomas!, { title: 'Klassekontakt' });
    teacherLink = await join(klass, uuids.Lene!, { title: 'Lærer' });
  });

  it('shows the children with their parents, a parent who is a member with their child, and the rest', async () => {
    const p = await page(klass);
    const name = nameOf(p);
    expect(p.families?.map((f) => [name(f.child), f.parents.map(name)])).toEqual([
      ['Ella', ['Kari', 'Ola']],
      ['Sofie', ['Marte', 'Thomas']]
    ]);
    expect(p.others.map(name)).toEqual(['Lene']);
    expect(p.group).toMatchObject({
      name: '3B',
      type: 'class',
      notes: 'Bursdager: hele klassen.',
      is_followed: false,
      path: [{ uuid: school, name: 'Lilleby skole' }]
    });
  });

  it('says who is family, who you are, and who is a member with which role', async () => {
    const p = await page(klass);
    const by = (first: string) => p.people.find((x) => x.first_name === first);
    expect(by('Ella')).toMatchObject({ family: true, is_self: false, birth_year: 2018 });
    expect(by('Ola')).toMatchObject({ is_self: true, family: false, member: null });
    expect(by('Kari')).toMatchObject({ family: true, member: null });
    expect(by('Thomas')?.member).toMatchObject({ title: 'Klassekontakt', group: null });
    expect(by('Marte')).toMatchObject({ family: false, member: null });
  });

  it('includes members of subgroups on the parent group’s page, saying where they are', async () => {
    const p = await page(school);
    expect(p.group.children).toEqual([{ uuid: klass, name: '3B', type: 'class', logo: null, member_count: 4 }]);
    const ella = p.people.find((x) => x.first_name === 'Ella');
    expect(ella?.member?.group).toEqual({ uuid: klass, name: '3B' });
  });

  it('counts someone who left as a former member, and leaves them out', async () => {
    await as(ola).put(`/api/companies/employees/${teacherLink}`).send({ end_date: '2026-06-20' }).expect(200);
    const p = await page(klass);
    expect(p.former_count).toBe(1);
    expect(p.others).toEqual([]);
    expect(p.people.map((x) => x.first_name)).not.toContain('Lene');
  });

  it('counts the posts you can see in the group and the groups under it', async () => {
    await as(ola).post('/api/posts').send({ body: 'Foreldremøte', company_uuid: klass }).expect(201);
    await as(kari).post('/api/posts').send({ body: 'Skolens dag', company_uuid: school }).expect(201);
    await as(kari)
      .post('/api/posts')
      .send({ body: 'Bare for Kari', company_uuid: klass, visibility: 'private' })
      .expect(201);
    await settle(); // the posts' notifications, so they do not land in a later test
    expect((await page(klass)).post_count).toBe(1);
    expect((await page(school)).post_count).toBe(2);
    expect((await page(klass, kari)).post_count).toBe(2);
  });

  it('is null for families in a workplace', async () => {
    const work = await group('Kontoret', 'company');
    await join(work, uuids.Marte!);
    expect((await page(work)).families).toBeNull();
  });

  it('shows or hides families as the group says, and follows its kind again on null', async () => {
    const work = await group('Familiebedriften', 'company');
    await join(work, uuids.Sofie!);
    await join(work, uuids.Marte!);
    // Colleagues: even a parent with their child here is not a family card by default
    expect((await page(work)).group.show_families).toBe(false);
    await as(ola).put(`/api/companies/${work}`).send({ show_families: true }).expect(200);
    const shown = await page(work);
    expect(shown.group.show_families).toBe(true);
    expect(shown.families?.map((f) => nameOf(shown)(f.child))).toEqual(['Sofie']);

    await as(ola).put(`/api/companies/${klass}`).send({ show_families: false }).expect(200);
    expect((await page(klass)).families).toBeNull();
    expect((await page(klass)).group.show_families).toBe(false);
    await as(ola).put(`/api/companies/${klass}`).send({ show_families: null }).expect(200);
    expect((await page(klass)).group.show_families).toBe(true);
  });

  it('does not show people the caller cannot see, nor count them', async () => {
    const secret = await person('Usynlig', { visibility: 'private' }, kari);
    await as(kari).post(`/api/companies/${klass}/employees`).send({ contact_uuid: secret }).expect(201);
    const forOla = await page(klass);
    expect(forOla.people.map((x) => x.uuid)).not.toContain(secret);
    const forKari = await page(klass, kari);
    expect(forKari.people.map((x) => x.uuid)).toContain(secret);
    const listed = (await directory()).groups.find((g) => g.uuid === klass);
    expect(listed?.member_count).toBe(3);
  });

  it('is a 404 for a group that is not there', async () => {
    await as(ola).get('/api/companies/nope/page').expect(404);
  });

  it('lists a sensitive member only in sensitive mode, and says so (the composer’s «Merk alle» skips them)', async () => {
    // A session in sensitive mode, as v1 and v2 turn it on
    const user = await db('users').where({ id: ola.id }).first();
    const sessionId = `00000000-0000-4000-9000-${String(ola.id).padStart(12, '0')}`;
    await db('sessions').where({ uuid: sessionId }).del();
    await db('sessions').insert({
      uuid: sessionId,
      user_id: ola.id,
      refresh_token_hash: `test-${sessionId}`,
      device_label: 'Test',
      ip_address: '127.0.0.1',
      is_active: true,
      expires_at: new Date(Date.now() + 86_400_000),
      show_sensitive_until: new Date(Date.now() + 3_600_000)
    });
    const auth = `Bearer ${generateAccessToken(user, sessionId)}`;

    const choir = await group('Koret', 'other');
    await join(choir, uuids.Marte!);
    const secret = await person('Hemmelig', { is_sensitive: true });
    await request(app)
      .post(`/api/companies/${choir}/employees`)
      .set('Authorization', auth)
      .send({ contact_uuid: secret })
      .expect(201);

    expect((await page(choir)).people.map((x) => x.first_name)).toEqual(['Marte']);
    const res = await request(app).get(`/api/companies/${choir}/page`).set('Authorization', auth).expect(200);
    const sensitive = strictPage.parse(res.body).people.map((x) => [x.first_name, x.sensitive]);
    expect(sensitive).toEqual([
      ['Hemmelig', true],
      ['Marte', false]
    ]);
  });

  describe('the list and «Følg»', () => {
    it('lists every group with its path, members and your family in it', async () => {
      const dir = await directory();
      const listed = dir.groups.find((g) => g.uuid === klass);
      expect(listed).toMatchObject({
        name: '3B',
        type: 'class',
        parent: { uuid: school, name: 'Lilleby skole' },
        path: ['Lilleby skole'],
        is_followed: false
      });
      expect(listed?.yours.map((y) => y.first_name)).toEqual(['Ella']);
      const top = dir.groups.find((g) => g.uuid === school);
      expect(top).toMatchObject({ subgroup_count: 1, member_count: 3 });
    });

    it('following a group makes its members followed in the person list, and is announced', async () => {
      const events = await eventsOf(() => as(kari).put(`/api/companies/${klass}`).send({ is_followed: true }).expect(200));
      expect(events).toEqual([{ type: 'group.changed', uuid: klass }]);
      expect((await directory()).groups.find((g) => g.uuid === klass)?.is_followed).toBe(true);
      const people = ContactDirectory.parse((await as(ola).get('/api/contacts/directory').expect(200)).body).people;
      expect(people.find((x) => x.first_name === 'Sofie')?.followed).toBe(true);
      expect(people.find((x) => x.first_name === 'Marte')?.followed).toBe(false);

      await as(ola).put(`/api/companies/${klass}`).send({ is_followed: false }).expect(200);
      expect((await page(klass)).group.is_followed).toBe(false);
    });
  });
});

describe('GET /api/addresses/map', () => {
  it('matches the contract and shows only people the caller can see', async () => {
    const add = async (contact: string, street: string, by = ola) => {
      const res = await as(by).post('/api/addresses').send({ contact_uuid: contact, street, city: 'Trondheim' }).expect(201);
      await db('addresses').where({ id: res.body.address.id }).update({ latitude: 63.43, longitude: 10.39 });
      return res.body.address.id as number;
    };
    const shared = await add(uuids.Marte!, 'Fjordgata 12');
    const secret = await person('Skjult', { visibility: 'private' }, kari);
    await as(kari).post('/api/addresses/link').send({ contact_uuid: secret, address_id: shared }).expect(201);
    const hidden = await add(secret, 'Hemmeligveien 1', kari);
    // No coordinates: not on the map.
    await as(ola).post('/api/addresses').send({ contact_uuid: uuids.Thomas, street: 'Ukjent 3' }).expect(201);

    const res = await as(ola).get('/api/addresses/map').expect(200);
    const map = AddressMap.extend({
      addresses: MapAddress.extend({ contacts: MapAddress.shape.contacts.element.strict().array() })
        .strict()
        .array()
    })
      .strict()
      .parse(res.body);
    const fjordgata = map.addresses.find((a) => a.address_id === shared);
    expect(fjordgata).toMatchObject({ street: 'Fjordgata 12', city: 'Trondheim', latitude: 63.43, longitude: 10.39 });
    expect(fjordgata?.contacts.map((c) => c.first_name)).toEqual(['Marte']);
    expect(map.addresses.map((a) => a.address_id)).not.toContain(hidden);
    expect(map.addresses.some((a) => a.street === 'Ukjent 3')).toBe(false);

    const forKari = (await as(kari).get('/api/addresses/map').expect(200)).body as AddressMap;
    expect(forKari.addresses.find((a) => a.address_id === shared)?.contacts.map((c) => c.first_name)).toEqual([
      'Marte',
      'Skjult'
    ]);
  });
});
