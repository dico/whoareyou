// Opprydding → Like grupper: two groups with the same name (often from an import), set aside
// as «not the same group», or merged: members joined with their dates, subgroups, posts and
// tags, dates, gifts and the gift note moved, empty fields filled in, and the one that goes
// deleted. The preview is the merge rolled back, so it must report exactly what the merge
// then does. Clean-up permission, as merging people. Also «who was in it when» for the composer.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DismissedGroupDuplicates,
  GroupDuplicates,
  GroupMemberHistory,
  GroupMergeReport
} from '../../../shared/contracts/src/index.ts';
import { GROUP_REFERENCES } from '../../src/domain/groups/merge.ts';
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

async function group(name: string, extra: Record<string, unknown> = {}): Promise<string> {
  return (await as(ola).post('/api/companies').send({ name, ...extra }).expect(201)).body.company.uuid as string;
}

async function person(first_name: string, extra: Record<string, unknown> = {}): Promise<string> {
  return (await as(ola).post('/api/contacts').send({ first_name, last_name: 'Lund', ...extra }).expect(201)).body.contact
    .uuid as string;
}

async function join(groupUuid: string, contact: string, extra: Record<string, unknown> = {}) {
  await as(ola).post(`/api/companies/${groupUuid}/employees`).send({ contact_uuid: contact, ...extra }).expect(201);
}

const idOf = async (uuid: string) => ((await db('companies').where({ uuid }).first('id')) as { id: number }).id;

const day = (v: Date | string | null) =>
  v === null ? null : v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : v.slice(0, 10);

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

describe('the merge knows every reference', () => {
  it('lists every foreign key to companies.id', async () => {
    const [rows] = (await db.raw(
      `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'companies' AND REFERENCED_COLUMN_NAME = 'id'`
    )) as [{ t: string; c: string }[]];
    const listed = new Set(GROUP_REFERENCES.map((r) => `${r.table}.${r.column}`));
    // A column here points at groups but the merge would lose it with the one that goes:
    // add it to GROUP_REFERENCES (domain/groups/merge.ts).
    expect(rows.map((r) => `${r.t}.${r.c}`).filter((k) => !listed.has(k)).sort()).toEqual([]);
  });

  it('names columns that exist', async () => {
    const [rows] = (await db.raw(
      `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()`
    )) as [{ t: string; c: string }[]];
    const columns = new Set(rows.map((r) => `${r.t}.${r.c}`));
    const named = GROUP_REFERENCES.flatMap((r) => [r.column, ...(r.sameAs ?? [])].map((c) => `${r.table}.${c}`));
    expect(named.filter((k) => !columns.has(k))).toEqual([]);
  });
});

describe('groups with the same name', () => {
  let first: string;
  let second: string;
  let other: string;

  beforeAll(async () => {
    first = await group('Prosessplattform workshop');
    second = await group('  prosessplattform   Workshop ');
    other = await group('Koret');
    await group('Korps');
  });

  const list = async (by = ola) =>
    strictly(GroupDuplicates, (await as(by).get('/api/companies/tools/duplicates').expect(200)).body);
  const ours = (d: GroupDuplicates) =>
    d.duplicates.filter((p) => [first, second, other].includes(p.group1.uuid));

  it('finds them by name, case and spaces aside, and nothing else', async () => {
    const pairs = ours(await list());
    expect(pairs).toHaveLength(1);
    expect(pairs[0]!.group1).toMatchObject({ uuid: first, name: 'Prosessplattform workshop', member_count: 0, post_count: 0 });
    expect(pairs[0]!.group2.uuid).toBe(second);
  });

  it('is clean-up: not for members unless the admins let them', async () => {
    await as(kari).get('/api/companies/tools/duplicates').expect(403);
    await as(kari).post('/api/companies/tools/dismiss-duplicate').send({ group1_uuid: first, group2_uuid: second }).expect(403);
    await as(kari).get(`/api/companies/tools/merge-preview?keep_uuid=${first}&merge_uuid=${second}`).expect(403);
    await as(kari).post('/api/companies/tools/merge').send({ keep_uuid: first, merge_uuid: second }).expect(403);
  });

  it('sets a pair aside as «not the same group», and brings it back', async () => {
    heard.length = 0;
    await as(ola).post('/api/companies/tools/dismiss-duplicate').send({ group1_uuid: second, group2_uuid: first }).expect(200);
    // Twice is still once
    await as(ola).post('/api/companies/tools/dismiss-duplicate').send({ group1_uuid: first, group2_uuid: second }).expect(200);
    expect(ours(await list())).toEqual([]);
    const aside = strictly(
      DismissedGroupDuplicates,
      (await as(ola).get('/api/companies/tools/dismissed-duplicates').expect(200)).body
    );
    expect(aside.dismissed.map((d) => [d.group1.uuid, d.group2.uuid])).toEqual([[first, second]]);
    await settle();
    expect(heard.filter((e) => e.type === 'cleanup.dismissed').map((e) => e.data)).toEqual([
      { kind: 'group' },
      { kind: 'group' }
    ]);

    await as(ola).post('/api/companies/tools/restore-duplicate').send({ group1_uuid: first, group2_uuid: second }).expect(200);
    expect(ours(await list())).toHaveLength(1);
    await as(ola).post('/api/companies/tools/dismiss-duplicate').send({ group1_uuid: first, group2_uuid: 'nope' }).expect(404);
  });
});

describe('merging two groups', () => {
  let keep: string;
  let gone: string;
  let both: string; // in both at the same time
  let back: string; // in the one that goes before, in the stayer later
  let onlyGone: string;
  let inGroup: string; // a post written in the one that goes
  let taggedBoth: string;
  let sub: string;

  beforeAll(async () => {
    keep = await group('Fotballaget', { type: 'team' });
    gone = await group('FOTBALLAGET', { type: 'team', description: 'Fra importen', website: 'https://fotball.example' });
    sub = await group('G12', { parent_uuid: gone });
    await db('companies').where({ uuid: gone }).update({ logo_path: 'companies/x/logo.webp', is_followed: true });
    await db('companies').where({ uuid: keep }).update({ website: 'https://lag.example' });

    both = await person('Both');
    back = await person('Back');
    onlyGone = await person('Only');
    await join(keep, both, { start_date: '2019-08-01', title: 'Keeper' });
    await join(gone, both, { start_date: '2018-08-01', end_date: '2020-06-30' });
    await join(gone, back, { start_date: '2015-01-01', end_date: '2016-12-31' });
    await join(keep, back, { start_date: '2022-01-01' });
    await join(gone, onlyGone, { title: 'Trener' });

    inGroup = (await as(ola).post('/api/posts').send({ body: 'Trening', company_uuid: gone }).expect(201)).body.post
      .uuid as string;
    taggedBoth = (
      await as(ola).post('/api/posts').send({ body: 'Cup', group_uuids: [keep, gone] }).expect(201)
    ).body.post.uuid as string;
    await as(ola).post(`/api/companies/${gone}/dates`).send({ title: 'Sesongavslutning', date: '2026-06-20' }).expect(201);
    if (await db.schema.hasTable('gift_notes')) {
      await db('gift_notes').insert([
        { tenant_id: tenantId, company_id: await idOf(keep), note: 'Liker kake' },
        { tenant_id: tenantId, company_id: await idOf(gone), note: '14 spillere' }
      ]);
    }
    // A pair set aside that names the one that goes is forgotten with it
    const third = await group('Fotballaget ');
    await as(ola).post('/api/companies/tools/dismiss-duplicate').send({ group1_uuid: gone, group2_uuid: third }).expect(200);
  });

  it('refuses itself, unknown groups and a group further down under the one that goes', async () => {
    await as(ola).post('/api/companies/tools/merge').send({ keep_uuid: keep, merge_uuid: keep }).expect(400);
    await as(ola).post('/api/companies/tools/merge').send({ keep_uuid: keep, merge_uuid: 'nope' }).expect(404);
    const child = await group('Fotballaget', { parent_uuid: sub });
    await as(ola).get(`/api/companies/tools/merge-preview?keep_uuid=${child}&merge_uuid=${gone}`).expect(400);
    await as(ola).delete(`/api/companies/${child}`).expect(200);
  });

  it('previews exactly what the merge then does, and does it', async () => {
    const preview = strictly(
      GroupMergeReport,
      (await as(ola).get(`/api/companies/tools/merge-preview?keep_uuid=${keep}&merge_uuid=${gone}`).expect(200)).body
    );
    // Nothing changed yet
    expect(await db('companies').where({ uuid: gone }).first('id')).toBeTruthy();

    heard.length = 0;
    const report = strictly(
      GroupMergeReport,
      (await as(ola).post('/api/companies/tools/merge').send({ keep_uuid: keep, merge_uuid: gone }).expect(200)).body
    );
    expect(report).toEqual(preview);
    const notes = await db.schema.hasTable('gift_notes');
    expect(report).toEqual({
      keep: { uuid: keep, name: 'Fotballaget', logo: 'companies/x/logo.webp' },
      merge: { uuid: gone, name: 'FOTBALLAGET', logo: 'companies/x/logo.webp' },
      counts: [
        { area: 'members', moved: 2, dropped: 0 },
        { area: 'subgroups', moved: 1, dropped: 0 },
        { area: 'posts', moved: 1, dropped: 1 },
        { area: 'dates', moved: 1, dropped: 0 }
      ],
      joined: 1,
      filled: ['logo', 'description'],
      differ: ['website'],
      notes_joined: notes,
      followed: true
    });
    await settle();
    expect(heard.filter((e) => e.type === 'group.merged').map((e) => e.data)).toEqual([{ kept: keep, merged: gone }]);
  });

  it('leaves everything with the one that stays', async () => {
    const keepId = await idOf(keep);
    expect(await db('companies').where({ uuid: gone }).first('id')).toBeUndefined();
    const g = await db('companies').where({ id: keepId }).first();
    expect(g).toMatchObject({ logo_path: 'companies/x/logo.webp', description: 'Fra importen', website: 'https://lag.example' });
    expect(Boolean(g.is_followed)).toBe(true);

    // Members: one membership for the time in both, two for the times apart
    const links = (await db('contact_companies')
      .join('contacts', 'contact_companies.contact_id', 'contacts.id')
      .where('contact_companies.company_id', keepId)
      .select('contacts.uuid', 'contact_companies.title', 'contact_companies.start_date', 'contact_companies.end_date')
      .orderBy('contact_companies.start_date')) as { uuid: string; title: string | null; start_date: Date | null; end_date: Date | null }[];
    const of = (uuid: string) => links.filter((l) => l.uuid === uuid).map((l) => [day(l.start_date), day(l.end_date), l.title]);
    expect(of(both)).toEqual([['2018-08-01', null, 'Keeper']]);
    expect(of(back)).toEqual([
      ['2015-01-01', '2016-12-31', null],
      ['2022-01-01', null, null]
    ]);
    expect(of(onlyGone)).toEqual([[null, null, 'Trener']]);

    expect((await db('companies').where({ uuid: sub }).first('parent_id')).parent_id).toBe(keepId);
    const postIn = await db('posts').where({ uuid: inGroup }).first('company_id');
    expect(postIn.company_id).toBe(keepId);
    const tags = await db('post_groups').join('posts', 'post_groups.post_id', 'posts.id').where('posts.uuid', taggedBoth).pluck('post_groups.company_id');
    expect(tags).toEqual([keepId]);
    expect(await db('group_dates').where({ company_id: keepId }).pluck('title')).toEqual(['Sesongavslutning']);
    if (await db.schema.hasTable('gift_notes')) {
      expect(await db('gift_notes').where({ company_id: keepId }).pluck('note')).toEqual(['Liker kake\n\n14 spillere']);
    }
    const aside = DismissedGroupDuplicates.parse(
      (await as(ola).get('/api/companies/tools/dismissed-duplicates').expect(200)).body
    );
    expect(aside.dismissed.filter((d) => [d.group1.uuid, d.group2.uuid].includes(gone))).toEqual([]);

    // The group's page counts them, and the posts are on its timeline
    const page = (await as(ola).get(`/api/companies/${keep}/page`).expect(200)).body;
    expect(page.people.filter((p: { member: unknown }) => p.member).map((p: { uuid: string }) => p.uuid).sort()).toEqual(
      [both, back, onlyGone].sort()
    );
    await as(ola).get(`/api/companies/${gone}/page`).expect(404);
  });
});

describe('who was in a group when', () => {
  it('lists everyone who is or was in it or a subgroup, with their times and death', async () => {
    const top = await group('Skolen');
    const klasse = await group('1A', { parent_uuid: top });
    const per = await person('Per', { deceased_date: '2019-03-01' });
    const eva = await person('Eva');
    await join(top, per, { start_date: '2010-01-01', end_date: '2018-12-31' });
    await join(klasse, eva, { start_date: '2020-08-15' });
    await join(top, eva);
    const history = strictly(
      GroupMemberHistory,
      (await as(ola).get(`/api/companies/${top}/member-history`).expect(200)).body
    );
    const byUuid = Object.fromEntries(history.members.map((m) => [m.uuid, m]));
    expect(byUuid[per]).toMatchObject({ deceased_date: '2019-03-01', spans: [{ start: '2010-01-01', end: '2018-12-31' }] });
    expect(byUuid[eva]!.spans).toEqual([
      { start: '2020-08-15', end: null },
      { start: null, end: null }
    ]);
    await as(kari).get(`/api/companies/${top}/member-history`).expect(200);
    await as(ola).get('/api/companies/nope/member-history').expect(404);
  });
});
