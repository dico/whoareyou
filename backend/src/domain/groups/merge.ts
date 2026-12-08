// Merging two groups that are the same group (Innstillinger → Opprydding → Like grupper). The
// one that goes is deleted, and everything in it is the other's: members (with their dates),
// subgroups, posts and tags, photos, dates, gifts and the gift note. Every column that points
// at companies.id is in GROUP_REFERENCES, and a test checks that list against the foreign keys
// in the database, so a new table cannot be forgotten. As for people (domain/contacts/merge.ts),
// the preview runs the very same merge in a transaction that is rolled back.
//
// Like merging people, this is clean-up ('cleanup', admins unless they let others).
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { GroupMergeArea, GroupMergeField, GroupMergeReport } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { buildGroupTree, descendantIds } from '../../utils/group-tree.js';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember } from '../contacts/access.ts';
import { hiddenFromMergeReport, type HiddenFromMergeReport } from '../gifts/access.ts';
import { findGroup, type GroupRow } from './service.ts';

type Tx = Knex.Transaction;

type Reference = {
  table: string;
  column: string;
  /**
   * members: the memberships, joined when someone was in both at the same time (joinMembers).
   * parent: subgroups, moved under the one that stays.
   * move: the row now belongs to the one that stays.
   * same: as move, unless the one that stays already has a row with the same values in
   *   these columns; then the row is the same thing twice and is deleted.
   * note: the gift note, put together with the other's.
   * forget: «not the same group» about the one that goes.
   */
  kind: 'members' | 'parent' | 'move' | 'same' | 'note' | 'forget';
  area?: GroupMergeArea;
  sameAs?: readonly string[];
};

/** Every column that points at companies.id. */
export const GROUP_REFERENCES: readonly Reference[] = [
  { table: 'contact_companies', column: 'company_id', kind: 'members', area: 'members' },
  { table: 'companies', column: 'parent_id', kind: 'parent', area: 'subgroups' },
  { table: 'company_photos', column: 'company_id', kind: 'move', area: 'photos' },
  { table: 'posts', column: 'company_id', kind: 'move', area: 'posts' },
  { table: 'post_groups', column: 'company_id', kind: 'same', area: 'posts', sameAs: ['post_id'] },
  { table: 'group_dates', column: 'company_id', kind: 'move', area: 'dates' },
  { table: 'gift_order_participants', column: 'company_id', kind: 'same', area: 'gifts', sameAs: ['order_id', 'role'] },
  { table: 'gift_event_recipient_members', column: 'company_id', kind: 'same', area: 'gifts', sameAs: ['recipient_id'] },
  { table: 'gift_notes', column: 'company_id', kind: 'note', area: 'gifts' },
  { table: 'dismissed_group_duplicates', column: 'company1_id', kind: 'forget' },
  { table: 'dismissed_group_duplicates', column: 'company2_id', kind: 'forget' }
];

const AREAS: readonly GroupMergeArea[] = ['members', 'subgroups', 'posts', 'photos', 'dates', 'gifts'];

/** The group's own fields filled in from the one that goes when empty; the column for each. */
const FILLED: readonly [GroupMergeField, keyof GroupRow][] = [
  ['logo', 'logo_path'],
  ['description', 'description'],
  ['notes', 'notes'],
  ['website', 'website'],
  ['phone', 'phone'],
  ['email', 'email'],
  ['org_number', 'org_number'],
  ['industry', 'industry'],
  ['address', 'address']
];

type Tally = Map<GroupMergeArea, { moved: number; dropped: number }>;

function count(tally: Tally, area: GroupMergeArea | undefined, key: 'moved' | 'dropped', n: number) {
  if (!n || !area) return;
  const entry = tally.get(area) ?? { moved: 0, dropped: 0 };
  entry[key] += n;
  tally.set(area, entry);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A DATE as YYYY-MM-DD (read as local midnight), so dates compare as text. */
function day(value: Date | string | null): string | null {
  if (value === null) return null;
  if (value instanceof Date) return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  return value.slice(0, 10);
}

type Membership = {
  id: number;
  contact_id: number;
  title: string | null;
  start_date: Date | string | null;
  end_date: Date | string | null;
};

/** Whether two memberships were at the same time; one without dates is any time. */
function overlap(a: Membership, b: Membership): boolean {
  const aStart = day(a.start_date) ?? '0000-00-00';
  const bStart = day(b.start_date) ?? '0000-00-00';
  const aEnd = day(a.end_date) ?? '9999-99-99';
  const bEnd = day(b.end_date) ?? '9999-99-99';
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Members: someone who was in both at the same time keeps one membership, from the earliest
 * start to the latest end (or still a member), with the stayer's title unless it has none.
 * Memberships at other times (left, came back) are moved as they are.
 */
async function joinMembers(tx: Tx, keepId: number, goneId: number, tally: Tally): Promise<number> {
  const columns = ['id', 'contact_id', 'title', 'start_date', 'end_date'];
  const gone = (await tx('contact_companies').where('company_id', goneId).select(columns)) as Membership[];
  const kept = (await tx('contact_companies').where('company_id', keepId).select(columns)) as Membership[];
  let joined = 0;
  for (const m of gone) {
    const same = kept.find((k) => k.contact_id === m.contact_id && overlap(k, m));
    if (!same) {
      count(tally, 'members', 'moved', await tx('contact_companies').where('id', m.id).update({ company_id: keepId }));
      continue;
    }
    const start = day(same.start_date) === null || day(m.start_date) === null
      ? null
      : [day(same.start_date)!, day(m.start_date)!].sort()[0]!;
    const end = day(same.end_date) === null || day(m.end_date) === null
      ? null
      : [day(same.end_date)!, day(m.end_date)!].sort()[1]!;
    await tx('contact_companies')
      .where('id', same.id)
      .update({ start_date: start, end_date: end, title: same.title || m.title || null });
    Object.assign(same, { start_date: start, end_date: end, title: same.title || m.title || null });
    await tx('contact_companies').where('id', m.id).del();
    joined++;
  }
  return joined;
}

/** A gift the caller may not see, or a plan row about a surprise for them: moved, not counted. */
function notCounted(ref: Reference, row: Record<string, unknown>, hidden: HiddenFromMergeReport): boolean {
  if (ref.table === 'gift_order_participants') return hidden.orders.has(row.order_id as number);
  if (ref.table === 'gift_event_recipient_members') return hidden.rows.has(row.recipient_id as number);
  return false;
}

/** Moves a `same` reference: the rows the one that stays already has are deleted instead. */
async function moveUnlessSame(
  tx: Tx,
  ref: Reference,
  keepId: number,
  goneId: number,
  tally: Tally,
  hidden: HiddenFromMergeReport
) {
  const sameAs = ref.sameAs ?? [];
  const rows = (await tx(ref.table).where(ref.column, goneId).select('id', ...sameAs)) as Record<string, unknown>[];
  for (const row of rows) {
    const counted: Tally = notCounted(ref, row, hidden) ? new Map() : tally;
    const match = (q: Knex.QueryBuilder) => {
      for (const column of sameAs) {
        const value = row[column];
        if (value === null || value === undefined) q.whereNull(column);
        else q.where(column, value as Knex.Value);
      }
    };
    const kept = await tx(ref.table).where(ref.column, keepId).modify(match).first('id');
    if (kept) count(counted, ref.area, 'dropped', await tx(ref.table).where('id', row.id as number).del());
    else count(counted, ref.area, 'moved', await tx(ref.table).where('id', row.id as number).update({ [ref.column]: keepId }));
  }
}

/** The gift note (one per group): moved, or added under the stayer's own. True if put together. */
async function joinNotes(tx: Tx, keepId: number, goneId: number, tally: Tally): Promise<boolean> {
  if (!(await tx.schema.hasTable('gift_notes'))) return false;
  const gone = (await tx('gift_notes').where('company_id', goneId).first('id', 'note')) as
    | { id: number; note: string }
    | undefined;
  if (!gone) return false;
  const kept = (await tx('gift_notes').where('company_id', keepId).first('id', 'note')) as
    | { id: number; note: string }
    | undefined;
  if (!kept) {
    count(tally, 'gifts', 'moved', await tx('gift_notes').where('id', gone.id).update({ company_id: keepId }));
    return false;
  }
  if (gone.note.trim() && gone.note.trim() !== kept.note.trim()) {
    await tx('gift_notes').where('id', kept.id).update({ note: `${kept.note.trimEnd()}\n\n${gone.note.trim()}` });
  }
  await tx('gift_notes').where('id', gone.id).del();
  return true;
}

const empty = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
const isOn = (v: unknown) => v === true || v === 1;
const ref = (g: GroupRow) => ({ uuid: g.uuid, name: g.name, logo: g.logo_path });

/**
 * The merge itself, inside a transaction. Returns what it did, without what the caller may
 * not know (`hidden`): gifts they may not see, and the gift note when they are in one of the
 * groups (it is not theirs to read). The merge moves it all the same.
 */
async function runMerge(tx: Tx, keep: GroupRow, gone: GroupRow, hidden: HiddenFromMergeReport): Promise<GroupMergeReport> {
  const tally: Tally = new Map();
  const ownNote = hidden.groups.has(keep.id) || hidden.groups.has(gone.id);
  let joined = 0;
  let notesJoined = false;

  // The stayer's own main photo stays the main one
  if (await tx('company_photos').where({ company_id: keep.id, is_primary: true }).first('id')) {
    await tx('company_photos').where({ company_id: gone.id }).update({ is_primary: false });
  }

  for (const r of GROUP_REFERENCES) {
    if (r.kind === 'members') {
      joined = await joinMembers(tx, keep.id, gone.id, tally);
    } else if (r.kind === 'parent') {
      // A subgroup of the one that goes is the stayer's; the stayer itself takes its place.
      if (keep.parent_id === gone.id) {
        await tx('companies').where('id', keep.id).update({ parent_id: gone.parent_id });
      }
      const moved = await tx('companies')
        .where({ parent_id: gone.id, tenant_id: keep.tenant_id })
        .whereNot('id', keep.id)
        .update({ parent_id: keep.id });
      count(tally, r.area, 'moved', moved);
    } else if (r.kind === 'move') {
      count(tally, r.area, 'moved', await tx(r.table).where(r.column, gone.id).update({ [r.column]: keep.id }));
    } else if (r.kind === 'same') {
      await moveUnlessSame(tx, r, keep.id, gone.id, tally, hidden);
    } else if (r.kind === 'note') {
      notesJoined = (await joinNotes(tx, keep.id, gone.id, ownNote ? new Map() : tally)) && !ownNote;
    } else {
      await tx(r.table).where(r.column, gone.id).del();
    }
  }
  // A post written in the group need not be tagged with it as well
  const tagged = await tx('post_groups')
    .where('company_id', keep.id)
    .whereIn('post_id', tx('posts').where('company_id', keep.id).select('id'))
    .del();
  count(tally, 'posts', 'dropped', tagged);

  const filled: GroupMergeField[] = [];
  const differ: GroupMergeField[] = [];
  const updates: Record<string, unknown> = {};
  for (const [field, column] of FILLED) {
    const mine = keep[column];
    const theirs = gone[column];
    if (empty(theirs)) continue;
    if (empty(mine)) {
      filled.push(field);
      updates[column] = theirs;
      // The address's point on the map goes with it
      if (column === 'address') Object.assign(updates, { latitude: gone.latitude, longitude: gone.longitude });
    } else if (String(mine).trim() !== String(theirs).trim()) {
      differ.push(field);
    }
  }
  const followed = !isOn(keep.is_followed) && isOn(gone.is_followed);
  if (followed) updates.is_followed = true;
  if (keep.show_families === null && gone.show_families !== null) updates.show_families = gone.show_families;
  if (Object.keys(updates).length) await tx('companies').where('id', keep.id).update({ ...updates, updated_at: tx.fn.now() });

  await tx('companies').where('id', gone.id).del();

  return {
    keep: ref({ ...keep, logo_path: (updates.logo_path as string | undefined) ?? keep.logo_path }),
    merge: ref(gone),
    counts: AREAS.flatMap((area) => {
      const entry = tally.get(area);
      return entry ? [{ area, ...entry }] : [];
    }),
    joined,
    filled,
    differ,
    notes_joined: notesJoined,
    followed
  };
}

async function load(anyCtx: Ctx, keepUuid: string, mergeUuid: string) {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  if (keepUuid === mergeUuid) throw new AppError('A group cannot be merged with itself', 400);
  const [keep, gone] = await Promise.all([findGroup(ctx, keepUuid), findGroup(ctx, mergeUuid)]);
  // Further down under the one that goes, its subgroups would end up under each other.
  const tree = buildGroupTree(
    (await db('companies').where({ tenant_id: ctx.tenantId }).select('id', 'uuid', 'name', 'parent_id')) as unknown[]
  );
  const below = descendantIds(tree, gone.id) as number[];
  if (below.includes(keep.id) && keep.parent_id !== gone.id) {
    throw new AppError('A group cannot be merged into a group further down under it', 400);
  }
  return { ctx, keep, gone, hidden: await hiddenFromMergeReport(ctx) };
}

/** Thrown to roll the preview back. */
class Preview extends Error {
  readonly report: GroupMergeReport;
  constructor(report: GroupMergeReport) {
    super('preview');
    this.report = report;
  }
}

/** GET /api/companies/tools/merge-preview: what merging would do, without doing it. */
export async function groupMergePreview(anyCtx: Ctx, keepUuid: string, mergeUuid: string): Promise<GroupMergeReport> {
  const { keep, gone, hidden } = await load(anyCtx, keepUuid, mergeUuid);
  try {
    await db.transaction(async (tx) => {
      throw new Preview(await runMerge(tx, keep, gone, hidden));
    });
  } catch (err) {
    if (err instanceof Preview) return err.report;
    throw err;
  }
  throw new Error('The merge preview was not rolled back');
}

/** POST /api/companies/tools/merge: `mergeUuid` becomes part of `keepUuid` and is deleted. */
export async function mergeGroups(anyCtx: Ctx, keepUuid: string, mergeUuid: string): Promise<GroupMergeReport> {
  const { ctx, keep, gone, hidden } = await load(anyCtx, keepUuid, mergeUuid);
  return withTx(ctx, async (tx, emit) => {
    const report = await runMerge(tx, keep, gone, hidden);
    emit('group.merged', { kept: keep.uuid, merged: gone.uuid });
    return report;
  });
}
