// Family links that seem to be missing (Innstillinger → Opprydding → Familie), by v1's
// rules: children of the same parent are siblings, a partner's children may be theirs too,
// a parent's parent is a grandparent, and so on. Only relationships between people the
// caller may see are used, so a suggestion never rests on someone hidden. A suggestion is
// accepted with POST /api/relationships (service.ts); one that is not wanted is set aside
// in dismissed_suggestions until it is brought back.
import { db } from '../../db.js';
import type {
  DismissedSuggestion,
  FamilySuggestion,
  SuggestionDismissal,
  SuggestionDone,
  SuggestionReason
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { avatarColumn, toIso } from '../contacts/queries.ts';

/** A relationship as rules read it: `type` is what `otherId` is to the person. */
type Edge = { otherId: number; type: string };

/**
 * A suggestion: `a` is `b`'s `type`. `via`: the people it goes through, in order (the sibling
 * whose child it is, the parent and their sibling for a cousin …), so the page can say whose.
 */
export type Inferred = { a: number; b: number; type: string; reason: SuggestionReason; via: number[] };

const PARTNERS = ['spouse', 'partner', 'boyfriend_girlfriend', 'cohabitant'];
const GRANDPARENT_PARTNERS = ['spouse', 'partner', 'cohabitant'];

/**
 * v1's rules over stored rows (contact, related, type: «related is contact's type»).
 * Each pair is suggested once, and never when the two are already related in any way.
 */
export function inferFamily(rows: readonly { contact_id: number; related_contact_id: number; type: string }[]): Inferred[] {
  const adj = new Map<number, Edge[]>();
  const related = new Set<string>();
  const key = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;
  const edges = (id: number) => adj.get(id) ?? [];
  for (const r of rows) {
    const inverse = r.type === 'parent' ? 'child' : r.type === 'child' ? 'parent' : r.type;
    adj.set(r.contact_id, [...edges(r.contact_id), { otherId: r.related_contact_id, type: r.type }]);
    adj.set(r.related_contact_id, [...edges(r.related_contact_id), { otherId: r.contact_id, type: inverse }]);
    related.add(key(r.contact_id, r.related_contact_id));
  }
  const of = (id: number, ...types: string[]) =>
    edges(id)
      .filter((e) => types.includes(e.type))
      .map((e) => e.otherId);

  const out: Inferred[] = [];
  const seen = new Set<string>();
  const suggest = (a: number, b: number, type: string, reason: SuggestionReason, via: number[]) => {
    if (a === b) return;
    const k = key(a, b);
    if (related.has(k) || seen.has(k)) return;
    seen.add(k);
    out.push({ a, b, type, reason, via });
  };

  for (const person of adj.keys()) {
    const parents = of(person, 'parent');
    const children = of(person, 'child');
    const partners = of(person, ...PARTNERS);
    const siblings = of(person, 'sibling');

    // Children of the same parent are siblings
    for (let i = 0; i < children.length; i++) {
      for (let j = i + 1; j < children.length; j++) suggest(children[i]!, children[j]!, 'sibling', 'siblings', [person]);
    }
    // A partner's child is theirs too, unless the child has two parents already
    for (const partner of partners) {
      for (const child of children) {
        if (edges(partner).some((e) => e.otherId === child && (e.type === 'child' || e.type === 'parent'))) continue;
        if (of(child, 'parent').length >= 2) continue;
        suggest(partner, child, 'parent', 'partner_children', [person]);
      }
    }
    // A parent's parent is a grandparent
    for (const parent of parents) {
      for (const gp of of(parent, 'parent')) suggest(gp, person, 'grandparent', 'grandparent', [parent]);
    }
    // A parent's sibling is an uncle or aunt
    for (const parent of parents) {
      for (const uncle of of(parent, 'sibling')) suggest(uncle, person, 'uncle_aunt', 'uncle_aunt', [parent]);
    }
    // A sibling's children: the person is their uncle or aunt
    for (const sibling of siblings) {
      for (const nibling of of(sibling, 'child')) suggest(person, nibling, 'uncle_aunt', 'nephew_niece', [sibling]);
    }
    // A parent's sibling's children are cousins
    for (const parent of parents) {
      for (const uncle of of(parent, 'sibling')) {
        for (const cousin of of(uncle, 'child')) suggest(person, cousin, 'cousin', 'cousin', [parent, uncle]);
      }
    }
    // A partner's parents are in-laws
    for (const partner of partners) {
      for (const inLaw of of(partner, 'parent')) suggest(inLaw, person, 'in-law', 'in_law', [partner]);
    }
    // A grandparent's partner is a grandparent too
    for (const parent of parents) {
      for (const gp of of(parent, 'parent')) {
        for (const gpPartner of of(gp, ...GRANDPARENT_PARTNERS)) {
          suggest(gpPartner, person, 'grandparent', 'grandparent_partner', [parent, gp]);
        }
      }
    }
  }
  return out;
}

const pairKey = (a: number, b: number, type: string) => `${Math.min(a, b)}-${Math.max(a, b)}-${type}`;

/** GET /api/relationships/suggestions */
export async function familySuggestions(anyCtx: Ctx): Promise<{ suggestions: FamilySuggestion[] }> {
  const ctx = requireMember(anyCtx);
  const [rows, people, types, dismissed] = await Promise.all([
    db('relationships as r')
      .join('relationship_types as t', 'r.relationship_type_id', 't.id')
      .join('contacts as a', 'r.contact_id', 'a.id')
      .join('contacts as b', 'r.related_contact_id', 'b.id')
      .where('r.tenant_id', ctx.tenantId)
      .modify(visibleContacts(ctx, 'a'))
      .modify(visibleContacts(ctx, 'b'))
      .select('r.contact_id', 'r.related_contact_id', 't.name as type') as Promise<
      { contact_id: number; related_contact_id: number; type: string }[]
    >,
    db('contacts')
      .modify(visibleContacts(ctx))
      .select('contacts.id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name', avatarColumn()) as Promise<
      { id: number; uuid: string; first_name: string; last_name: string | null; avatar: string | null }[]
    >,
    db('relationship_types')
      .where((w) => w.whereNull('tenant_id').orWhere('tenant_id', ctx.tenantId))
      .select('id', 'name') as Promise<{ id: number; name: string }[]>,
    db('dismissed_suggestions')
      .where({ tenant_id: ctx.tenantId })
      .select('contact1_id', 'contact2_id', 'suggested_type') as Promise<
      { contact1_id: number; contact2_id: number; suggested_type: string }[]
    >
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  const typeId = new Map(types.map((t) => [t.name, t.id]));
  const setAside = new Set(dismissed.map((d) => pairKey(d.contact1_id, d.contact2_id, d.suggested_type)));
  const person = (p: (typeof people)[number]) => ({
    uuid: p.uuid,
    first_name: p.first_name,
    last_name: p.last_name,
    avatar: p.avatar ?? null
  });

  const suggestions: FamilySuggestion[] = [];
  for (const s of inferFamily(rows)) {
    const a = byId.get(s.a);
    const b = byId.get(s.b);
    if (!a || !b || setAside.has(pairKey(s.a, s.b, s.type))) continue;
    suggestions.push({
      contact1: person(a),
      contact2: person(b),
      suggested_type: s.type,
      reason: s.reason,
      type_id: typeId.get(s.type) ?? null,
      via: s.via.flatMap((id) => {
        const p = byId.get(id);
        return p ? [person(p)] : [];
      })
    });
  }
  return { suggestions };
}

async function pairOf(ctx: MemberCtx, input: SuggestionDismissal) {
  const rows = (await db('contacts')
    .modify(visibleContacts(ctx))
    .whereIn('contacts.uuid', [input.contact1_uuid, input.contact2_uuid])
    .select('contacts.id', 'contacts.uuid')) as { id: number; uuid: string }[];
  const a = rows.find((r) => r.uuid === input.contact1_uuid);
  const b = rows.find((r) => r.uuid === input.contact2_uuid);
  if (!a || !b || a.id === b.id) throw new NotFoundError('Contact not found');
  return {
    tenant_id: ctx.tenantId,
    contact1_id: Math.min(a.id, b.id),
    contact2_id: Math.max(a.id, b.id),
    suggested_type: input.suggested_type
  };
}

/** POST /api/relationships/suggestions/dismiss */
export async function dismissSuggestion(anyCtx: Ctx, input: SuggestionDismissal): Promise<SuggestionDone> {
  const ctx = requireMember(anyCtx);
  const where = await pairOf(ctx, input);
  await withTx(ctx, async (tx, emit) => {
    if (!(await tx('dismissed_suggestions').where(where).first('id'))) {
      await tx('dismissed_suggestions').insert({ ...where, dismissed_by: ctx.userId });
    }
    emit('cleanup.dismissed', { kind: 'suggestion' });
  });
  return { message: 'Suggestion dismissed' };
}

/** POST /api/relationships/suggestions/restore */
export async function restoreSuggestion(anyCtx: Ctx, input: SuggestionDismissal): Promise<SuggestionDone> {
  const ctx = requireMember(anyCtx);
  const where = await pairOf(ctx, input);
  await withTx(ctx, async (tx, emit) => {
    await tx('dismissed_suggestions').where(where).del();
    emit('cleanup.dismissed', { kind: 'suggestion' });
  });
  return { message: 'Suggestion restored' };
}

/** GET /api/relationships/suggestions/dismissed: about people the caller may see. */
export async function dismissedSuggestions(anyCtx: Ctx): Promise<{ dismissed: DismissedSuggestion[] }> {
  const ctx = requireMember(anyCtx);
  const avatar = (alias: string) =>
    db.raw(
      `(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = ${alias}.id AND cp.is_primary = true LIMIT 1) as ${alias === 'c1' ? 'contact1' : 'contact2'}_avatar`
    );
  const rows = (await db('dismissed_suggestions')
    .join('contacts as c1', 'dismissed_suggestions.contact1_id', 'c1.id')
    .join('contacts as c2', 'dismissed_suggestions.contact2_id', 'c2.id')
    .where('dismissed_suggestions.tenant_id', ctx.tenantId)
    .modify(visibleContacts(ctx, 'c1'))
    .modify(visibleContacts(ctx, 'c2'))
    .select(
      'c1.uuid as contact1_uuid',
      'c1.first_name as contact1_first',
      'c1.last_name as contact1_last',
      avatar('c1'),
      'c2.uuid as contact2_uuid',
      'c2.first_name as contact2_first',
      'c2.last_name as contact2_last',
      avatar('c2'),
      'dismissed_suggestions.suggested_type',
      'dismissed_suggestions.created_at'
    )
    .orderBy('dismissed_suggestions.created_at', 'desc')) as (Omit<DismissedSuggestion, 'created_at'> & {
    created_at: Date | string;
  })[];
  return { dismissed: rows.map((r) => ({ ...r, created_at: toIso(r.created_at) })) };
}
