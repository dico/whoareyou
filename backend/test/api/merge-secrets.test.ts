// What a merge says it moves (people and groups, preview and merge) leaves out the gifts the
// caller may not see (someone else's private idea, a surprise for them) and the gift note about
// them or a group they are in (domain/gifts/access.ts hiddenFromMergeReport). The merge itself
// moves everything.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GroupMergeReport, MergeReport } from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let family: Family;
let ola: Member; // admin, merges
let kari: Member; // member, keeps secrets

async function person(first_name: string) {
  const res = await as(ola).post('/api/contacts').send({ first_name, last_name: 'Test' }).expect(201);
  return res.body.contact.uuid as string;
}

async function group(name: string) {
  const res = await as(ola).post('/api/companies').send({ name }).expect(201);
  return res.body.company.uuid as string;
}

const idOf = async (table: string, uuid: string) =>
  ((await db(table).where({ uuid }).first('id')) as { id: number }).id;

async function gift(by: Member, title: string, body: Record<string, unknown>) {
  await as(by)
    .post('/api/gifts/orders')
    .send({ title, status: 'reserved', order_type: 'outgoing', ...body })
    .expect(201);
  return ((await db('gift_orders').where({ title, tenant_id: family.tenantId }).first('id')) as { id: number }).id;
}

function giftCount(report: { counts: { area: string; moved: number; dropped: number }[] }) {
  const gifts = report.counts.find((c) => c.area === 'gifts');
  return { moved: gifts?.moved ?? 0, dropped: gifts?.dropped ?? 0 };
}

beforeAll(async () => {
  family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

describe('merging people', () => {
  it('counts only the gifts the caller may see, and moves them all', async () => {
    const marte = await person('Marte');
    const copy = await person('Marte');
    const hidden = await gift(kari, 'Karis hemmelige idé', { visibility: 'private', recipient_uuids: [copy] });
    await gift(ola, 'Olas bok', { visibility: 'shared', recipient_uuids: [copy] });

    const query = `?keep_uuid=${marte}&merge_uuid=${copy}`;
    const preview = MergeReport.parse((await as(ola).get(`/api/contacts/tools/merge-preview${query}`).expect(200)).body);
    expect(giftCount(preview)).toEqual({ moved: 1, dropped: 0 });

    const merged = MergeReport.parse(
      (await as(ola).post('/api/contacts/tools/merge').send({ keep_uuid: marte, merge_uuid: copy }).expect(200)).body
    );
    expect(giftCount(merged)).toEqual({ moved: 1, dropped: 0 });
    // Kari's idea is now for the one who stays
    const recipient = (await db('gift_order_participants')
      .where({ order_id: hidden, role: 'recipient' })
      .first('contact_id')) as { contact_id: number };
    expect(recipient.contact_id).toBe(await idOf('contacts', marte));
  });

  it('says nothing of a surprise for the caller or the gift note about them', async () => {
    const copy = await person('Ola');
    await gift(kari, 'Overraskelse til Ola', { visibility: 'shared', recipient_uuids: [ola.contactUuid] });
    await as(kari).put('/api/gifts/notes').send({ type: 'contact', uuid: ola.contactUuid, note: 'Str. M' }).expect(200);

    const query = `?keep_uuid=${copy}&merge_uuid=${ola.contactUuid}`;
    const preview = MergeReport.parse((await as(ola).get(`/api/contacts/tools/merge-preview${query}`).expect(200)).body);
    expect(giftCount(preview)).toEqual({ moved: 0, dropped: 0 });
    // Kari, who may see both, is told
    await db('users').where({ id: kari.id }).update({ role: 'admin' });
    try {
      const hers = MergeReport.parse((await as(kari).get(`/api/contacts/tools/merge-preview${query}`).expect(200)).body);
      expect(giftCount(hers).moved).toBe(2);
    } finally {
      await db('users').where({ id: kari.id }).update({ role: 'member' });
    }
  });
});

describe('merging groups', () => {
  it('counts only the gifts the caller may see, and not the gift note of a group they are in', async () => {
    const keep = await group('Korpset');
    const gone = await group('Korpset (kopi)');
    const goneId = await idOf('companies', gone);
    const olaId = await idOf('contacts', ola.contactUuid);
    await db('contact_companies').insert({ contact_id: olaId, company_id: goneId, tenant_id: family.tenantId });

    await gift(kari, 'Gave til korpset', { visibility: 'shared', recipient_company_uuids: [gone] });
    await gift(kari, 'Karis idé til korpset', { visibility: 'private', recipient_company_uuids: [gone] });
    await gift(ola, 'Olas kake', { visibility: 'shared', giver_company_uuids: [gone] });
    await as(kari).put('/api/gifts/notes').send({ type: 'company', uuid: gone, note: 'Liker kaker' }).expect(200);

    const query = `?keep_uuid=${keep}&merge_uuid=${gone}`;
    const preview = GroupMergeReport.parse(
      (await as(ola).get(`/api/companies/tools/merge-preview${query}`).expect(200)).body
    );
    expect(giftCount(preview)).toEqual({ moved: 1, dropped: 0 });
    expect(preview.notes_joined).toBe(false);

    const merged = GroupMergeReport.parse(
      (await as(ola).post('/api/companies/tools/merge').send({ keep_uuid: keep, merge_uuid: gone }).expect(200)).body
    );
    expect(giftCount(merged)).toEqual({ moved: 1, dropped: 0 });
    // The note went with the group all the same
    const keepId = await idOf('companies', keep);
    expect(await db('gift_notes').where({ company_id: keepId }).first('note')).toMatchObject({ note: 'Liker kaker' });
  });
});
