// People who may be the same person (Innstillinger → Opprydding → Personer), as v1 found
// them: alike names (also spelt a little differently), and the same birthday, e-mail or
// phone number. Only people the caller may see are compared (access.ts), so a list never
// shows someone hidden. A pair marked «not the same person» is left out until it is
// brought back. Merging is merge.ts.
import { db } from '../../db.js';
import type {
  CleanupDone,
  DismissedDuplicate,
  DuplicateDismissal,
  DuplicatePair,
  DuplicateReason
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requireMember, visibleContacts, type MemberCtx } from './access.ts';
import { avatarColumn, toIso } from './queries.ts';

type Candidate = {
  id: number;
  uuid: string;
  first_name: string;
  last_name: string | null;
  birth_year: number | null;
  birth_month: number | null;
  birth_day: number | null;
  avatar: string | null;
};

const normalize = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const normalizePhone = (s: string | null | undefined) => (s ?? '').replace(/[\s\-().+]/g, '');

/** Single-character edits from a to b. */
export function levenshtein(a: string, b: string): number {
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: a.length + 1 }, (_, j) => j);
  for (let i = 1; i <= b.length; i++) {
    const row = [i];
    for (let j = 1; j <= a.length; j++) {
      row[j] =
        b[i - 1] === a[j - 1]
          ? prev[j - 1]!
          : Math.min(prev[j - 1]! + 1, row[j - 1]! + 1, prev[j]! + 1);
    }
    prev = row;
  }
  return prev[a.length]!;
}

/** Close enough: at most two edits, and at most 30 % of the longer name. */
function nearly(a: string, b: string): boolean {
  const dist = levenshtein(a, b);
  return dist <= 2 && dist / Math.max(a.length, b.length) <= 0.3;
}

type Field = { type: 'email' | 'phone'; value: string };

/**
 * Whether two first names are one the short form of the other, by whole words: every word of
 * the shorter is a word of the longer, or starts the longer's first word («Jon» and «Jonathan»,
 * «Kari» and «Kari N.», «Torine» and «Idunn Torine»). Not letters inside a word: «Kenneth» is
 * not «Idunn Torine Kennethsdatter» (11 Dec 2026, a father and daughter came out as 100 %).
 */
export function similarFirstNames(a: string, b: string): boolean {
  const words = (s: string) => s.split(/[\s-]+/).filter(Boolean);
  // The shorter: fewer words, or as many but fewer letters («Jon» before «Jonathan»).
  const aFirst = words(a).length < words(b).length || (words(a).length === words(b).length && a.length <= b.length);
  const [short, long] = aFirst ? [words(a), words(b)] : [words(b), words(a)];
  if (!short.length || !long.length) return false;
  return short.every((w) => long.includes(w) || (w.length > 1 && long[0]!.startsWith(w)));
}

/**
 * Whether the shorter full name's words are all words of the longer, whole («Geir Trang» and
 * «Geir Trang Olsen»), not letters inside a word («Silja» is not «Siljan Vemunstad Andresen»).
 */
function sameWords(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const words = long.split(/[\s-]+/);
  return short.split(/[\s-]+/).every((w) => words.includes(w));
}

/** How alike two people are (0–100), and why; v1's rules and weights. */
export function compare(
  a: Pick<Candidate, 'first_name' | 'last_name' | 'birth_year' | 'birth_month' | 'birth_day'>,
  b: Pick<Candidate, 'first_name' | 'last_name' | 'birth_year' | 'birth_month' | 'birth_day'>,
  aFields: readonly Field[] = [],
  bFields: readonly Field[] = []
): { score: number; reasons: DuplicateReason[] } {
  let score = 0;
  const reasons: DuplicateReason[] = [];
  const aFirst = normalize(a.first_name);
  const bFirst = normalize(b.first_name);
  const aLast = normalize(a.last_name);
  const bLast = normalize(b.last_name);
  const aFull = `${aFirst} ${aLast}`.trim();
  const bFull = `${bFirst} ${bLast}`.trim();

  if (aFirst && aFirst === bFirst && aLast === bLast) {
    score += 80;
    reasons.push('exact_name');
  } else if (aFirst === bFirst && aFirst.length > 1) {
    score += 30;
    reasons.push('first_name');
    if (aLast && bLast && (aLast.includes(bLast) || bLast.includes(aLast))) {
      score += 30;
      reasons.push('similar_last_name');
    }
  } else if (aLast && aLast === bLast && aLast.length > 2) {
    // "Jon" and "Jonathan"
    if (aFirst && bFirst && similarFirstNames(aFirst, bFirst)) {
      score += 50;
      reasons.push('similar_first_name');
    }
  } else if (aFull.length > 3 && bFull.length > 3 && sameWords(aFull, bFull)) {
    // The name split differently: "Geir Trang" + "Olsen" and "Geir" + "Trang"
    score += 60;
    reasons.push('similar_full_name');
  }

  // Spelt a little differently: "Øivind" and "Øyvind"
  if (score === 0 && aLast && aLast === bLast && aFirst.length > 2 && bFirst.length > 2 && nearly(aFirst, bFirst)) {
    score += 60;
    reasons.push('fuzzy_name');
  }
  if (score === 0 && aFirst && aFirst === bFirst && aLast.length > 2 && bLast.length > 2 && nearly(aLast, bLast)) {
    score += 60;
    reasons.push('fuzzy_name');
  }

  if (score < 30) return { score: 0, reasons: [] };

  if (a.birth_year && a.birth_year === b.birth_year) {
    score += 10;
    reasons.push('birth_year');
  }
  if (a.birth_month && a.birth_month === b.birth_month && a.birth_day && a.birth_day === b.birth_day) {
    score += 15;
    reasons.push('birthday');
  }
  for (const af of aFields) {
    for (const bf of bFields) {
      if (af.type !== bf.type) continue;
      if (af.type === 'email' && normalize(af.value) === normalize(bf.value)) {
        score += 30;
        reasons.push('email');
      }
      if (af.type === 'phone' && normalizePhone(af.value) === normalizePhone(bf.value)) {
        score += 25;
        reasons.push('phone');
      }
    }
  }
  return { score: Math.min(score, 100), reasons };
}

const pairKey = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;

/** GET /api/contacts/tools/duplicates */
export async function findDuplicates(anyCtx: Ctx): Promise<{ duplicates: DuplicatePair[] }> {
  const ctx = requireMember(anyCtx);
  const people = (await db('contacts')
    .modify(visibleContacts(ctx))
    .select(
      'contacts.id',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contacts.birth_year',
      'contacts.birth_month',
      'contacts.birth_day',
      avatarColumn()
    )) as Candidate[];
  const ids = people.map((p) => p.id);
  // Pets (someone has them as «Eier»: the row A → B, owner, says B is A's owner, so A is the
  // pet) are never the same as a person: «Silja» the pony is not «Siljan».
  const pets = new Set(
    ids.length
      ? (
          (await db('relationships')
            .join('relationship_types', 'relationships.relationship_type_id', 'relationship_types.id')
            .where('relationships.tenant_id', ctx.tenantId)
            .where('relationship_types.name', 'owner')
            .select('relationships.contact_id')) as { contact_id: number }[]
        ).map((r) => r.contact_id)
      : []
  );

  const fields = ids.length
    ? ((await db('contact_fields')
        .join('contact_field_types', 'contact_fields.field_type_id', 'contact_field_types.id')
        .whereIn('contact_fields.contact_id', ids)
        .whereIn('contact_field_types.name', ['email', 'phone'])
        .select('contact_fields.contact_id', 'contact_field_types.name as type', 'contact_fields.value')) as (Field & {
        contact_id: number;
      })[])
    : [];
  const fieldsOf = new Map<number, Field[]>();
  for (const f of fields) {
    const list = fieldsOf.get(f.contact_id) ?? [];
    list.push({ type: f.type, value: f.value });
    fieldsOf.set(f.contact_id, list);
  }

  const dismissed = (await db('dismissed_duplicates')
    .where({ tenant_id: ctx.tenantId })
    .select('contact1_id', 'contact2_id')) as { contact1_id: number; contact2_id: number }[];
  const notSame = new Set(dismissed.map((d) => pairKey(d.contact1_id, d.contact2_id)));

  const person = (c: Candidate) => ({
    uuid: c.uuid,
    first_name: c.first_name,
    last_name: c.last_name,
    avatar: c.avatar ?? null,
    birth_year: c.birth_year
  });
  const duplicates: DuplicatePair[] = [];
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i]!;
      const b = people[j]!;
      if (pets.has(a.id) !== pets.has(b.id)) continue;
      const { score, reasons } = compare(a, b, fieldsOf.get(a.id), fieldsOf.get(b.id));
      if (score < 50 || notSame.has(pairKey(a.id, b.id))) continue;
      duplicates.push({ contact1: person(a), contact2: person(b), score, reasons });
    }
  }
  duplicates.sort((x, y) => y.score - x.score);
  return { duplicates };
}

/** Both people, if the caller may see them; otherwise 404. */
async function pairOf(ctx: MemberCtx, input: DuplicateDismissal) {
  const rows = (await db('contacts')
    .modify(visibleContacts(ctx))
    .whereIn('contacts.uuid', [input.contact1_uuid, input.contact2_uuid])
    .select('contacts.id', 'contacts.uuid')) as { id: number; uuid: string }[];
  const a = rows.find((r) => r.uuid === input.contact1_uuid);
  const b = rows.find((r) => r.uuid === input.contact2_uuid);
  if (!a || !b || a.id === b.id) throw new NotFoundError('Contact not found');
  return { min: Math.min(a.id, b.id), max: Math.max(a.id, b.id) };
}

/** POST /api/contacts/tools/dismiss-duplicate: «not the same person». */
export async function dismissDuplicate(anyCtx: Ctx, input: DuplicateDismissal): Promise<CleanupDone> {
  const ctx = requireMember(anyCtx);
  const { min, max } = await pairOf(ctx, input);
  await withTx(ctx, async (tx, emit) => {
    const where = { tenant_id: ctx.tenantId, contact1_id: min, contact2_id: max };
    if (!(await tx('dismissed_duplicates').where(where).first('id'))) {
      await tx('dismissed_duplicates').insert({ ...where, dismissed_by: ctx.userId });
    }
    emit('cleanup.dismissed', { kind: 'duplicate' });
  });
  return { success: true };
}

/** POST /api/contacts/tools/restore-duplicate: back in the list. */
export async function restoreDuplicate(anyCtx: Ctx, input: DuplicateDismissal): Promise<CleanupDone> {
  const ctx = requireMember(anyCtx);
  const { min, max } = await pairOf(ctx, input);
  await withTx(ctx, async (tx, emit) => {
    await tx('dismissed_duplicates').where({ tenant_id: ctx.tenantId, contact1_id: min, contact2_id: max }).del();
    emit('cleanup.dismissed', { kind: 'duplicate' });
  });
  return { success: true };
}

/** GET /api/contacts/tools/dismissed-duplicates: pairs of people the caller may see. */
export async function dismissedDuplicates(anyCtx: Ctx): Promise<{ dismissed: DismissedDuplicate[] }> {
  const ctx = requireMember(anyCtx);
  const rows = (await db('dismissed_duplicates')
    .join('contacts as c1', 'dismissed_duplicates.contact1_id', 'c1.id')
    .join('contacts as c2', 'dismissed_duplicates.contact2_id', 'c2.id')
    .where('dismissed_duplicates.tenant_id', ctx.tenantId)
    .modify(visibleContacts(ctx, 'c1'))
    .modify(visibleContacts(ctx, 'c2'))
    .select(
      'c1.uuid as contact1_uuid',
      'c1.first_name as contact1_first',
      'c1.last_name as contact1_last',
      db.raw(
        '(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = c1.id AND cp.is_primary = true LIMIT 1) as contact1_avatar'
      ),
      'c2.uuid as contact2_uuid',
      'c2.first_name as contact2_first',
      'c2.last_name as contact2_last',
      db.raw(
        '(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = c2.id AND cp.is_primary = true LIMIT 1) as contact2_avatar'
      ),
      'dismissed_duplicates.created_at'
    )
    .orderBy('dismissed_duplicates.created_at', 'desc')) as (Omit<DismissedDuplicate, 'created_at'> & {
    created_at: Date | string;
  })[];
  return { dismissed: rows.map((r) => ({ ...r, created_at: toIso(r.created_at) })) };
}
