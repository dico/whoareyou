// Opprydding: people who may be the same, merging them (the preview is the merge rolled
// back, so it must report exactly what the merge then does), the same address twice,
// missing family links and relationships that do not add up. The lists show only people
// the caller may see, merges are for admins, and every answer is read strictly: a contract
// parse that drops a field the API sent fails the test.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AddressDuplicates,
  AddressMerged,
  ConsistencyIssues,
  DismissedDuplicates,
  DismissedSuggestions,
  FamilySuggestions,
  MergeReport,
  PeopleDuplicates
} from '../../../shared/contracts/src/index.ts';
import { CONTACT_LISTS, CONTACT_REFERENCES } from '../../src/domain/contacts/merge.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member; // admin
let kari: Member; // member
let tenantId: number;
const heard: AppEvent[] = [];
let stopListening: () => void;

/** Parsed with the contract, and nothing the API sent was dropped on the way. */
function strictly<T>(schema: { parse: (v: unknown) => T }, body: unknown): T {
  const parsed = schema.parse(body);
  expect(parsed).toEqual(body);
  return parsed;
}

async function person(body: object, by = ola): Promise<string> {
  return (await as(by).post('/api/contacts').send(body).expect(201)).body.contact.uuid as string;
}

const idOf = async (uuid: string) => ((await db('contacts').where({ uuid }).first('id')) as { id: number }).id;

/** `related` is `contact`'s `type`. */
async function relate(contact: string, type: string, related: string) {
  await as(ola).post('/api/relationships').send({ contact_uuid: contact, related_contact_uuid: related, type }).expect(201);
}

let fieldTypes: Record<string, number>;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  tenantId = family.tenantId;
  stopListening = on('*', (event) => {
    if (event.tenantId === tenantId) heard.push(event);
  });
  const types = (await as(ola).get('/api/contacts/field-types/list')).body.types as { id: number; name: string }[];
  fieldTypes = Object.fromEntries(types.map((t) => [t.name, t.id]));
});

afterAll(async () => {
  stopListening();
  await db.destroy();
});

describe('the merge knows every table that points at a person', () => {
  it('lists every foreign key to contacts.id', async () => {
    const [rows] = (await db.raw(
      `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'contacts' AND REFERENCED_COLUMN_NAME = 'id'`
    )) as [{ t: string; c: string }[]];
    const listed = new Set(CONTACT_REFERENCES.map((r) => `${r.table}.${r.column}`));
    // A column here points at contacts but the merge would leave it on the one who goes:
    // add it to CONTACT_REFERENCES (domain/contacts/merge.ts).
    expect(rows.map((r) => `${r.t}.${r.c}`).filter((k) => !listed.has(k)).sort()).toEqual([]);
  });

  it('names columns that exist', async () => {
    const [rows] = (await db.raw(
      `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()`
    )) as [{ t: string; c: string }[]];
    const columns = new Set(rows.map((r) => `${r.t}.${r.c}`));
    const named = [
      ...CONTACT_REFERENCES.flatMap((r) => [r.column, ...(r.sameAs ?? [])].map((c) => `${r.table}.${c}`)),
      ...CONTACT_LISTS.map((l) => `${l.table}.${l.column}`)
    ];
    expect(named.filter((k) => !columns.has(k))).toEqual([]);
  });
});

describe('people who may be the same', () => {
  let keep: string;
  let gone: string;
  let ella: string;
  let per: string;

  beforeAll(async () => {
    keep = await person({ first_name: 'Kari N.', last_name: 'Nordby', birth_year: 1980 });
    gone = await person({
      first_name: 'Kari',
      last_name: 'Nordby',
      birth_year: 1980,
      birth_month: 5,
      birth_day: 17,
      nickname: 'Kajsa',
      how_we_met: 'Studiet',
      is_favorite: true
    });
    ella = await person({ first_name: 'Ella', last_name: 'Nordby', birth_year: 2010 });
    per = await person({ first_name: 'Per', last_name: 'Nordby', birth_year: 1978 });

    // The same phone number on both (dropped), and an e-mail only the one who goes has (moved)
    for (const [who, type, value] of [
      [keep, 'phone', '912 34 567'],
      [gone, 'phone', '912 34 567'],
      [gone, 'email', 'kari@example.com']
    ] as const) {
      await as(ola).post(`/api/contacts/${who}/fields`).send({ field_type_id: fieldTypes[type], value }).expect(201);
    }
    // Ella's parent twice (one is dropped), Per is the partner of the one who goes (moved),
    // and the two are siblings of each other (deleted: nobody is their own sibling)
    await relate(ella, 'parent', keep);
    await relate(ella, 'parent', gone);
    await relate(gone, 'spouse', per);
    await relate(keep, 'sibling', gone);
    // Posts about the one who goes
    for (const body of ['Kari på hytta', 'Kari og Per i Roma']) {
      await as(ola).post('/api/posts').send({ body, contact_uuids: [gone] }).expect(201);
    }
  });

  it('lists the pair, the surest first, with v1’s reasons', async () => {
    const { duplicates } = strictly(PeopleDuplicates, (await as(ola).get('/api/contacts/tools/duplicates').expect(200)).body);
    const pair = duplicates.find((d) => [d.contact1.uuid, d.contact2.uuid].sort().join() === [keep, gone].sort().join());
    expect(pair).toBeDefined();
    expect(pair!.reasons).toEqual(expect.arrayContaining(['similar_first_name', 'birth_year', 'phone']));
    expect(duplicates.map((d) => d.score)).toEqual([...duplicates.map((d) => d.score)].sort((a, b) => b - a));
  });

  it('only compares people the caller may see', async () => {
    const secret = await person({ first_name: 'Kari', last_name: 'Nordby', visibility: 'private' }, kari);
    const forOla = (await as(ola).get('/api/contacts/tools/duplicates').expect(200)).body as PeopleDuplicates;
    expect(JSON.stringify(forOla)).not.toContain(secret);
    // Clean-up is for admins unless they let members (domain/auth/permissions.ts)
    await as(ola).put('/api/auth/permissions').send({ role: 'member', action: 'cleanup', scope: 'all' }).expect(200);
    const forKari = (await as(kari).get('/api/contacts/tools/duplicates').expect(200)).body as PeopleDuplicates;
    await as(ola).delete('/api/auth/permissions').expect(200);
    expect(JSON.stringify(forKari)).toContain(secret);
    // Ola cannot set aside a pair with someone he cannot see
    await as(ola)
      .post('/api/contacts/tools/dismiss-duplicate')
      .send({ contact1_uuid: secret, contact2_uuid: gone })
      .expect(404);
  });

  it('sets a pair aside as «not the same» and brings it back', async () => {
    const pair = { contact1_uuid: ella, contact2_uuid: per };
    await as(ola).post('/api/contacts/tools/dismiss-duplicate').send(pair).expect(200);
    const { dismissed } = strictly(
      DismissedDuplicates,
      (await as(ola).get('/api/contacts/tools/dismissed-duplicates').expect(200)).body
    );
    expect(dismissed.map((d) => [d.contact1_uuid, d.contact2_uuid].sort().join())).toContain([ella, per].sort().join());
    await as(ola).post('/api/contacts/tools/restore-duplicate').send(pair).expect(200);
    const after = (await as(ola).get('/api/contacts/tools/dismissed-duplicates').expect(200)).body as DismissedDuplicates;
    expect(after.dismissed).toEqual([]);
  });

  it('merges for admins only', async () => {
    const input = { keep_uuid: keep, merge_uuid: gone };
    await as(kari).get(`/api/contacts/tools/merge-preview?keep_uuid=${keep}&merge_uuid=${gone}`).expect(403);
    await as(kari).post('/api/contacts/tools/merge').send(input).expect(403);
    await as(ola).post('/api/contacts/tools/merge').send({ keep_uuid: keep, merge_uuid: keep }).expect(400);
  });

  it('previews exactly what the merge then does, and changes nothing until then', async () => {
    const before = await db('contact_fields').where({ contact_id: await idOf(gone) }).count({ n: '*' });
    const preview = strictly(
      MergeReport,
      (await as(ola).get(`/api/contacts/tools/merge-preview?keep_uuid=${keep}&merge_uuid=${gone}`).expect(200)).body
    );
    // Nothing changed
    expect(await db('contact_fields').where({ contact_id: await idOf(gone) }).count({ n: '*' })).toEqual(before);
    expect((await db('contacts').where({ uuid: gone }).first('deleted_at')).deleted_at).toBeNull();

    expect(preview.keep.uuid).toBe(keep);
    expect(preview.merge.uuid).toBe(gone);
    const counts = Object.fromEntries(preview.counts.map((c) => [c.area, { moved: c.moved, dropped: c.dropped }]));
    expect(counts.fields).toEqual({ moved: 1, dropped: 1 });
    expect(counts.relationships).toEqual({ moved: 1, dropped: 1 });
    expect(counts.posts?.moved).toBeGreaterThanOrEqual(2);
    expect(preview.between).toBe(1);
    expect(preview.filled).toEqual(['nickname', 'birth_month', 'birth_day', 'how_we_met']);
    expect(preview.differ).toEqual([]);
    expect(preview.favorite).toBe(true);

    heard.length = 0;
    const done = strictly(
      MergeReport,
      (await as(ola).post('/api/contacts/tools/merge').send({ keep_uuid: keep, merge_uuid: gone }).expect(200)).body
    );
    await settle(50);
    expect(done).toEqual(preview);
    expect(heard.map((e) => ({ type: e.type, ...e.data }))).toEqual([
      { type: 'contact.merged', kept: keep, merged: gone }
    ]);

    // The one who goes is in the bin, with nothing left pointing at them
    const goneId = await idOf(gone);
    const keepId = await idOf(keep);
    expect((await db('contacts').where({ id: goneId }).first('deleted_at')).deleted_at).not.toBeNull();
    for (const ref of CONTACT_REFERENCES) {
      const [{ n }] = (await db(ref.table).where(ref.column, goneId).count({ n: '*' })) as [{ n: number }];
      expect(Number(n), `${ref.table}.${ref.column}`).toBe(0);
    }
    const kept = await db('contacts').where({ id: keepId }).first();
    expect(kept).toMatchObject({ nickname: 'Kajsa', birth_month: 5, birth_day: 17, how_we_met: 'Studiet' });
    const rels = await db('relationships').where({ contact_id: keepId }).orWhere({ related_contact_id: keepId });
    expect(rels).toHaveLength(2); // Ella's parent and Per's spouse, once each
    await as(ola).get(`/api/contacts/tools/merge-preview?keep_uuid=${keep}&merge_uuid=${gone}`).expect(404);
  });
});

describe('the same address twice', () => {
  it('lists the copies and merges them into one, for admins', async () => {
    const a = await person({ first_name: 'Anne', last_name: 'Vik' });
    const b = await person({ first_name: 'Bjørn', last_name: 'Vik' });
    const first = (
      await as(ola).post('/api/addresses').send({ contact_uuid: a, street: 'Storgata 1', postal_code: '0150', city: 'Oslo' }).expect(201)
    ).body.address.id as number;
    const second = (
      await as(ola).post('/api/addresses').send({ contact_uuid: b, street: 'storgata 1 ', postal_code: '0150', city: 'OSLO' }).expect(201)
    ).body.address.id as number;
    await as(ola).post('/api/addresses/link').send({ contact_uuid: a, address_id: second }).expect(201);

    const list = strictly(AddressDuplicates, (await as(ola).get('/api/addresses/duplicates').expect(200)).body);
    const group = list.duplicates.find((g) => g.addresses.some((x) => x.id === first));
    expect(group?.addresses.map((x) => x.id)).toEqual([first, second]);
    expect(group?.addresses[1]?.contacts.map((c) => c.first_name).sort()).toEqual(['Anne', 'Bjørn']);

    await as(kari).post('/api/addresses/merge').send({ keep_id: first, merge_ids: [second] }).expect(403);
    const merged = strictly(
      AddressMerged,
      (await as(ola).post('/api/addresses/merge').send({ keep_id: first, merge_ids: [second] }).expect(200)).body
    );
    expect(merged).toMatchObject({ moved: 1, dropped: 1, removed: 1 });
    expect(await db('addresses').where({ id: second }).first()).toBeUndefined();
    const at = await db('contact_addresses').where({ address_id: first }).select('contact_id');
    expect(at.map((r) => r.contact_id).sort()).toEqual([await idOf(a), await idOf(b)].sort());
  });
});

describe('family links and relationships', () => {
  let mor: string, sonja: string, stian: string, barn: string;

  beforeAll(async () => {
    mor = await person({ first_name: 'Mor', last_name: 'Lie', birth_year: 1950 });
    sonja = await person({ first_name: 'Sonja', last_name: 'Lie', birth_year: 1980 });
    stian = await person({ first_name: 'Stian', last_name: 'Lie', birth_year: 1982 });
    barn = await person({ first_name: 'Barn', last_name: 'Lie', birth_year: 1990 });
    await relate(sonja, 'parent', mor);
    await relate(stian, 'parent', mor);
    // Stored the wrong way round: «Mor is Barn's child»
    await relate(mor, 'parent', barn);
  });

  it('suggests that two children of the same mother are siblings, and sets a suggestion aside', async () => {
    const { suggestions } = strictly(
      FamilySuggestions,
      (await as(ola).get('/api/relationships/suggestions').expect(200)).body
    );
    const siblings = suggestions.find(
      (s) => s.suggested_type === 'sibling' && [s.contact1.uuid, s.contact2.uuid].sort().join() === [sonja, stian].sort().join()
    );
    expect(siblings).toMatchObject({ reason: 'siblings' });
    // Through whom: the mother they share
    expect(siblings?.via.map((p) => p.uuid)).toEqual([mor]);
    expect(siblings?.type_id).toEqual(expect.any(Number));

    const dismissal = { contact1_uuid: sonja, contact2_uuid: stian, suggested_type: 'sibling' };
    await as(ola).post('/api/relationships/suggestions/dismiss').send(dismissal).expect(200);
    const { dismissed } = strictly(
      DismissedSuggestions,
      (await as(ola).get('/api/relationships/suggestions/dismissed').expect(200)).body
    );
    expect(dismissed).toHaveLength(1);
    const after = (await as(ola).get('/api/relationships/suggestions').expect(200)).body as FamilySuggestions;
    expect(after.suggestions.some((s) => s.suggested_type === 'sibling' && s.contact1.uuid === sonja)).toBe(false);
    await as(ola).post('/api/relationships/suggestions/restore').send(dismissal).expect(200);
  });

  it('finds the relationship whose birth years say it is the wrong way round', async () => {
    const { issues } = strictly(ConsistencyIssues, (await as(ola).get('/api/relationships/consistency').expect(200)).body);
    const wrong = issues.find((i) => i.contact1.uuid === mor && i.contact2.uuid === barn);
    expect(wrong).toMatchObject({ type: 'age', severity: 'high', rel_type: 'parent', suggest_swap: true });
    expect(wrong?.contact2.birth_year).toBe(1990);
  });

  it('says which rows a guess from the rest of the family builds on, and leaves a plain fan alone', async () => {
    const rune = await person({ first_name: 'Rune', last_name: 'Berg' });
    const sval = await person({ first_name: 'Sval', last_name: 'Berg' });
    const mica = await person({ first_name: 'Mica', last_name: 'Berg' });
    const myrtel = await person({ first_name: 'Myrtel', last_name: 'Berg' });
    const ella = await person({ first_name: 'Ella', last_name: 'Berg' });
    await relate(sval, 'parent', rune);
    await relate(mica, 'parent', rune);
    await relate(ella, 'parent', rune); // Ella has no other rows: never judged
    await relate(sval, 'sibling', myrtel);
    await relate(mica, 'sibling', myrtel);
    // Stored the wrong way round: «Myrtel is Rune's parent», but Myrtel is Sval's and Mica's sibling
    await relate(rune, 'parent', myrtel);

    const { issues } = strictly(ConsistencyIssues, (await as(ola).get('/api/relationships/consistency').expect(200)).body);
    const berg = new Set([rune, sval, mica, myrtel, ella]);
    const flagged = issues.filter((i) => berg.has(i.contact1.uuid));
    expect(flagged).toHaveLength(1);
    expect(flagged[0]).toMatchObject({
      type: 'direction',
      reason: 'generation',
      severity: 'medium',
      suggest_swap: true,
      contact1: { uuid: rune },
      contact2: { uuid: myrtel },
      rel_type: 'parent'
    });
    // «contact2 is contact1's rel_type», as stored
    const said = flagged[0]?.evidence?.map((e) => `${e.contact2.first_name} ${e.rel_type} ${e.contact1.first_name}`);
    expect(said).toEqual(['Rune parent Sval', 'Myrtel sibling Sval', 'Myrtel sibling Mica']);
  });
});
