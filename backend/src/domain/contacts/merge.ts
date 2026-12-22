// Merging two people who are the same person (Innstillinger → Opprydding, and v1's
// POST /api/contacts/tools/merge). Everything that points at the one who goes is moved to the
// one who stays, by the list in CONTACT_REFERENCES; a test checks that list against every
// foreign key to contacts in the database, so a new table cannot be forgotten.
//
// The preview runs the very same merge in a transaction that is rolled back, so what it
// reports is what the merge does, row for row.
//
// A merge rewrites rows in many areas' tables (posts, gifts, addresses ...). That is the one
// write here that is not the contacts area's own; the table names come from the list, which
// is why the table-ownership lint rule does not see them.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { MergeArea, MergeField, MergeReport } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ConflictError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requirePermission } from '../auth/permissions.ts';
import { hiddenFromMergeReport, type HiddenFromMergeReport } from '../gifts/access.ts';
import { requireMember, visibleContacts } from './access.ts';
import { avatarColumn } from './queries.ts';

type Tx = Knex.Transaction;

type Reference = {
  table: string;
  column: string;
  /** What the person's row is about, for the report. */
  area: MergeArea;
  /**
   * move: the row now points at the one who stays.
   * same: as move, unless the one who stays already has a row with the same values in
   *   these columns; then the row is the same thing twice and is deleted.
   * pair: relationships, moved by mergeRelationships.
   * forget: «not the same person» and dismissed family suggestions about the one who goes.
   */
  kind: 'move' | 'same' | 'pair' | 'forget';
  sameAs?: readonly string[];
};

/** Every column that points at contacts.id. */
export const CONTACT_REFERENCES: readonly Reference[] = [
  { table: 'posts', column: 'contact_id', area: 'posts', kind: 'move' },
  { table: 'post_contacts', column: 'contact_id', area: 'posts', kind: 'same', sameAs: ['post_id'] },
  { table: 'posts', column: 'author_contact_id', area: 'posts', kind: 'move' },
  { table: 'post_comments', column: 'contact_id', area: 'posts', kind: 'move' },
  { table: 'post_reactions', column: 'contact_id', area: 'posts', kind: 'move' },
  { table: 'contact_photos', column: 'contact_id', area: 'photos', kind: 'move' },
  { table: 'photo_tags', column: 'contact_id', area: 'photos', kind: 'move' },
  { table: 'contact_fields', column: 'contact_id', area: 'fields', kind: 'same', sameAs: ['field_type_id', 'value'] },
  { table: 'contact_addresses', column: 'contact_id', area: 'addresses', kind: 'same', sameAs: ['address_id'] },
  { table: 'contact_companies', column: 'contact_id', area: 'groups', kind: 'same', sameAs: ['company_id'] },
  { table: 'contact_labels', column: 'contact_id', area: 'labels', kind: 'same', sameAs: ['label_id'] },
  { table: 'relationships', column: 'contact_id', area: 'relationships', kind: 'pair' },
  { table: 'relationships', column: 'related_contact_id', area: 'relationships', kind: 'pair' },
  { table: 'life_events', column: 'contact_id', area: 'lifeEvents', kind: 'move' },
  { table: 'life_event_contacts', column: 'contact_id', area: 'lifeEvents', kind: 'same', sameAs: ['life_event_id'] },
  { table: 'gift_events', column: 'honoree_contact_id', area: 'gifts', kind: 'move' },
  { table: 'gift_event_honorees', column: 'contact_id', area: 'gifts', kind: 'same', sameAs: ['event_id'] },
  { table: 'gift_order_participants', column: 'contact_id', area: 'gifts', kind: 'same', sameAs: ['order_id', 'role'] },
  { table: 'gift_event_recipient_members', column: 'contact_id', area: 'gifts', kind: 'same', sameAs: ['recipient_id'] },
  { table: 'gift_wishlists', column: 'contact_id', area: 'gifts', kind: 'move' },
  // One gift note per person: the one who stays keeps theirs, if they have one.
  { table: 'gift_notes', column: 'contact_id', area: 'gifts', kind: 'same', sameAs: ['tenant_id'] },
  { table: 'wishlist_share_contacts', column: 'contact_id', area: 'gifts', kind: 'same', sameAs: ['share_id'] },
  { table: 'reminders', column: 'contact_id', area: 'reminders', kind: 'move' },
  { table: 'tasks', column: 'contact_id', area: 'reminders', kind: 'move' },
  { table: 'portal_guests', column: 'linked_contact_id', area: 'portal', kind: 'move' },
  { table: 'portal_guest_contacts', column: 'contact_id', area: 'portal', kind: 'same', sameAs: ['portal_guest_id'] },
  { table: 'users', column: 'linked_contact_id', area: 'account', kind: 'move' },
  { table: 'tenant_members', column: 'linked_contact_id', area: 'account', kind: 'move' },
  { table: 'contact_views', column: 'contact_id', area: 'other', kind: 'same', sameAs: ['user_id'] },
  { table: 'user_notification_overrides', column: 'contact_id', area: 'other', kind: 'same', sameAs: ['user_id', 'type'] },
  { table: 'dismissed_duplicates', column: 'contact1_id', area: 'other', kind: 'forget' },
  { table: 'dismissed_duplicates', column: 'contact2_id', area: 'other', kind: 'forget' },
  { table: 'dismissed_suggestions', column: 'contact1_id', area: 'other', kind: 'forget' },
  { table: 'dismissed_suggestions', column: 'contact2_id', area: 'other', kind: 'forget' }
];

/** People kept as a JSON list in a column, by uuid or by id. */
export const CONTACT_LISTS: readonly { table: string; column: string; by: 'uuid' | 'id'; area: MergeArea }[] = [
  { table: 'book_jobs', column: 'contact_uuids', by: 'uuid', area: 'other' },
  { table: 'signage_screens', column: 'contact_uuids', by: 'uuid', area: 'other' },
  { table: 'portal_share_links', column: 'contact_ids', by: 'id', area: 'portal' }
];

/** The order the report lists areas in. */
const AREAS: readonly MergeArea[] = [
  'posts',
  'photos',
  'fields',
  'addresses',
  'groups',
  'labels',
  'relationships',
  'lifeEvents',
  'gifts',
  'reminders',
  'portal',
  'account',
  'other'
];

/** The person's own fields that are filled in from the one who goes when empty, as in v1. */
const FILLED: readonly MergeField[] = [
  'last_name',
  'nickname',
  'birth_year',
  'birth_month',
  'birth_day',
  'deceased_date',
  'how_we_met',
  'notes'
];

type Person = {
  id: number;
  uuid: string;
  first_name: string;
  last_name: string | null;
  avatar: string | null;
  visibility: string | null;
  is_favorite: number | boolean;
  is_sensitive: number | boolean;
} & Partial<Record<MergeField, unknown>>;

async function findPerson(ctx: Ctx, uuid: string): Promise<Person> {
  const person = (await db('contacts')
    .modify(visibleContacts(ctx))
    .where('contacts.uuid', uuid)
    .first('contacts.*', avatarColumn())) as Person | undefined;
  if (!person) throw new NotFoundError('Contact not found');
  return person;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A value as text, so two values can be compared (a DATE is read as local midnight). */
function plain(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value);
}

type Tally = Map<MergeArea, { moved: number; dropped: number }>;

function count(tally: Tally, area: MergeArea, key: 'moved' | 'dropped', n: number) {
  if (!n) return;
  const entry = tally.get(area) ?? { moved: 0, dropped: 0 };
  entry[key] += n;
  tally.set(area, entry);
}

/**
 * Rows the report leaves out (domain/gifts/access.ts hiddenFromMergeReport): a gift the
 * caller may not see, a plan row about a surprise for them, the gift note about them.
 */
function notCounted(
  ref: Reference,
  row: Record<string, unknown>,
  keep: Person,
  gone: Person,
  hidden: HiddenFromMergeReport
): boolean {
  if (ref.table === 'gift_order_participants') return hidden.orders.has(row.order_id as number);
  if (ref.table === 'gift_event_recipient_members') return hidden.rows.has(row.recipient_id as number);
  if (ref.table === 'gift_notes') {
    return hidden.selfId !== null && (keep.id === hidden.selfId || gone.id === hidden.selfId);
  }
  return false;
}

/** Moves a `same` reference: the rows the one who stays already has are deleted instead. */
async function moveUnlessSame(
  tx: Tx,
  ref: Reference,
  keepId: number,
  goneId: number,
  tally: Tally,
  hiddenRow: (row: Record<string, unknown>) => boolean = () => false
) {
  const sameAs = ref.sameAs ?? [];
  const rows = (await tx(ref.table).where(ref.column, goneId).distinct(sameAs)) as Record<string, unknown>[];
  for (const row of rows) {
    // Moved or deleted all the same, but not counted for the caller
    const counted: Tally = hiddenRow(row) ? new Map() : tally;
    const match = (q: Knex.QueryBuilder) => {
      for (const column of sameAs) {
        const value = row[column];
        if (value === null || value === undefined) q.whereNull(column);
        else q.where(column, value as Knex.Value);
      }
    };
    const kept = await tx(ref.table).where(ref.column, keepId).modify(match).first(ref.column);
    if (kept) {
      count(counted, ref.area, 'dropped', await tx(ref.table).where(ref.column, goneId).modify(match).del());
    } else {
      const moved = await tx(ref.table)
        .where(ref.column, goneId)
        .modify(match)
        .update({ [ref.column]: keepId });
      count(counted, ref.area, 'moved', moved);
    }
  }
}

/**
 * Relationships: those between the two go (they would be someone related to themselves);
 * where the one who stays is already related to the same person (either way round, since
 * a pair has one row), theirs is kept and the other deleted; the rest are moved.
 */
async function mergeRelationships(tx: Tx, table: string, keepId: number, goneId: number, tally: Tally) {
  const between = await tx(table)
    .where((w) => w.where({ contact_id: keepId, related_contact_id: goneId }))
    .orWhere((w) => w.where({ contact_id: goneId, related_contact_id: keepId }))
    .del();
  for (const [own, other] of [
    ['contact_id', 'related_contact_id'],
    ['related_contact_id', 'contact_id']
  ] as const) {
    const rows = (await tx(table).where(own, goneId).select('id', other)) as Record<string, number>[];
    for (const row of rows) {
      const exists = await tx(table)
        .where((w) => w.where({ contact_id: keepId, related_contact_id: row[other] }))
        .orWhere((w) => w.where({ contact_id: row[other], related_contact_id: keepId }))
        .first('id');
      if (exists) count(tally, 'relationships', 'dropped', await tx(table).where('id', row.id).del());
      else count(tally, 'relationships', 'moved', await tx(table).where('id', row.id).update({ [own]: keepId }));
    }
  }
  return between;
}

/** The JSON lists that name the one who goes name the one who stays instead. */
async function mergeLists(tx: Tx, tenantId: number, keep: Person, gone: Person, tally: Tally) {
  for (const list of CONTACT_LISTS) {
    const from = list.by === 'uuid' ? gone.uuid : gone.id;
    const to = list.by === 'uuid' ? keep.uuid : keep.id;
    const rows = (await tx(list.table)
      .where('tenant_id', tenantId)
      .whereNotNull(list.column)
      .select('id', list.column)) as Record<string, unknown>[];
    for (const row of rows) {
      const raw = row[list.column];
      const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!Array.isArray(value) || !value.includes(from)) continue;
      const next = [...new Set(value.map((v: unknown) => (v === from ? to : v)))];
      await tx(list.table)
        .where('id', row.id as number)
        .update({ [list.column]: JSON.stringify(next) });
      count(tally, list.area, 'moved', 1);
    }
  }
}

const isOn = (v: unknown) => v === true || v === 1;

/**
 * The merge itself, inside a transaction. Returns what it did, without the gifts the caller
 * may not see (`hidden`): the merge moves them all the same.
 */
async function runMerge(
  tx: Tx,
  tenantId: number,
  keep: Person,
  gone: Person,
  hidden: HiddenFromMergeReport
): Promise<MergeReport> {
  const tally: Tally = new Map();
  let between = 0;
  let forgotten = 0;

  // A person may be the user of only one account in the household
  const accounts = (await tx('tenant_members')
    .where('tenant_id', tenantId)
    .whereIn('linked_contact_id', [keep.id, gone.id])
    .distinct('linked_contact_id')) as { linked_contact_id: number }[];
  if (accounts.length > 1) {
    throw new ConflictError('Both people are linked to a user account; they cannot be merged');
  }

  // Photos and addresses: the one who stays keeps their own main photo and address
  for (const table of ['contact_photos', 'contact_addresses']) {
    const hasPrimary = await tx(table).where({ contact_id: keep.id, is_primary: true }).first('id');
    if (hasPrimary) await tx(table).where({ contact_id: gone.id }).update({ is_primary: false });
  }

  const pairsDone = new Set<string>();
  for (const ref of CONTACT_REFERENCES) {
    if (ref.kind === 'move') {
      count(tally, ref.area, 'moved', await tx(ref.table).where(ref.column, gone.id).update({ [ref.column]: keep.id }));
    } else if (ref.kind === 'same') {
      await moveUnlessSame(tx, ref, keep.id, gone.id, tally, (row) => notCounted(ref, row, keep, gone, hidden));
    } else if (ref.kind === 'pair') {
      if (pairsDone.has(ref.table)) continue;
      pairsDone.add(ref.table);
      between += await mergeRelationships(tx, ref.table, keep.id, gone.id, tally);
    } else {
      forgotten += await tx(ref.table).where(ref.column, gone.id).del();
    }
  }
  await mergeLists(tx, tenantId, keep, gone, tally);

  // The person's own fields: empty ones are filled in; where both differ, the kept value stays
  const filled: MergeField[] = [];
  const differ: MergeField[] = [];
  const updates: Record<string, unknown> = {};
  for (const field of FILLED) {
    const mine = plain(keep[field]);
    const theirs = plain(gone[field]);
    if (theirs === null) continue;
    if (mine === null) {
      filled.push(field);
      updates[field] = gone[field];
    } else if (mine !== theirs) {
      differ.push(field);
    }
  }
  const favorite = !isOn(keep.is_favorite) && isOn(gone.is_favorite);
  const sensitive = !isOn(keep.is_sensitive) && isOn(gone.is_sensitive);
  if (favorite) updates.is_favorite = true;
  if (sensitive) updates.is_sensitive = true;
  if (Object.keys(updates).length) await tx('contacts').where('id', keep.id).update(updates);

  await tx('contacts').where('id', gone.id).update({ deleted_at: tx.fn.now() });

  const person = (p: Person) => ({
    uuid: p.uuid,
    first_name: p.first_name,
    last_name: p.last_name,
    avatar: p.avatar
  });
  return {
    keep: person(keep),
    merge: person(gone),
    counts: AREAS.flatMap((area) => {
      const entry = tally.get(area);
      return entry ? [{ area, ...entry }] : [];
    }),
    between,
    forgotten,
    filled,
    differ,
    favorite,
    sensitive,
    visibility:
      (keep.visibility ?? 'shared') === (gone.visibility ?? 'shared')
        ? null
        : { keep: keep.visibility ?? 'shared', merge: gone.visibility ?? 'shared' }
  };
}

async function load(anyCtx: Ctx, keepUuid: string, mergeUuid: string) {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  if (!keepUuid || !mergeUuid) throw new AppError('keep_uuid and merge_uuid required', 400);
  if (keepUuid === mergeUuid) throw new AppError('A person cannot be merged with themselves', 400);
  return {
    ctx,
    keep: await findPerson(ctx, keepUuid),
    gone: await findPerson(ctx, mergeUuid),
    hidden: await hiddenFromMergeReport(ctx)
  };
}

/** Thrown to roll the preview back. */
class Preview extends Error {
  readonly report: MergeReport;
  constructor(report: MergeReport) {
    super('preview');
    this.report = report;
  }
}

/** GET /api/contacts/tools/merge-preview (admins): what merging would do, without doing it. */
export async function mergePreview(anyCtx: Ctx, keepUuid: string, mergeUuid: string): Promise<MergeReport> {
  const { ctx, keep, gone, hidden } = await load(anyCtx, keepUuid, mergeUuid);
  try {
    await db.transaction(async (tx) => {
      throw new Preview(await runMerge(tx, ctx.tenantId, keep, gone, hidden));
    });
  } catch (err) {
    if (err instanceof Preview) return err.report;
    throw err;
  }
  throw new Error('The merge preview was not rolled back');
}

/** POST /api/contacts/tools/merge (admins): `mergeUuid` becomes part of `keepUuid`. */
export async function mergeContacts(anyCtx: Ctx, keepUuid: string, mergeUuid: string): Promise<MergeReport> {
  const { ctx, keep, gone, hidden } = await load(anyCtx, keepUuid, mergeUuid);
  return withTx(ctx, async (tx, emit) => {
    const report = await runMerge(tx, ctx.tenantId, keep, gone, hidden);
    emit('contact.merged', { kept: keep.uuid, merged: gone.uuid });
    return report;
  });
}
