// Reading relationships. The tree (v2) gets everyone and every relationship
// the caller can see in one answer, and lays out each view itself.
import { db } from '../../db.js';
import type { GraphPerson, GraphRelationship, PortalTree, RelationshipGraph } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { getLinkedContactId } from '../../utils/tenant.js';
import { requireMember, visibleContacts } from '../contacts/access.ts';
import { avatarColumn } from '../contacts/queries.ts';
import { guestPeople, requireGuestRight } from '../portal/access.ts';

/** Relationships the portal's tree draws: b is a's type. Partners only while they last. */
const TREE_PARENT = ['parent', 'stepparent'];
const TREE_PARTNER = ['spouse', 'partner', 'cohabitant', 'boyfriend_girlfriend'];
const TREE_TYPES = [...TREE_PARENT, ...TREE_PARTNER, 'grandparent', 'sibling'];

/**
 * GET /api/portal/tree (see_tree, docs/portal.md «Slektstre»): the guest's people and their
 * closest family, read only: parents, grandparents (through the parents, or stored as such),
 * siblings (stored, or the parents' other children), partners and children. Besides the
 * guest's own people, only people shared with the family (not private, not deleted, never
 * sensitive), with name and picture, and the relationships between them.
 */
export async function portalTree(anyCtx: Ctx): Promise<PortalTree> {
  const { ctx } = await requireGuestRight(anyCtx, 'see_tree');
  // The guest's own people show even when private: the admin chose them for this guest
  const center = await guestPeople(ctx);
  const visible = (await db('contacts').modify(visibleContacts(ctx)).pluck('contacts.id')) as number[];
  const shown = new Set([...visible, ...center]);
  if (!center.length) return { center: [], people: [], relationships: [] };

  const links = (await db('relationships as r')
    .join('relationship_types as t', 'r.relationship_type_id', 't.id')
    .where('r.tenant_id', ctx.tenantId)
    .whereIn('t.name', TREE_TYPES)
    .where((w) => w.whereNull('r.end_date').orWhereNotIn('t.name', TREE_PARTNER))
    .select('r.contact_id as a', 'r.related_contact_id as b', 't.name as type')) as {
    a: number;
    b: number;
    type: string;
  }[];
  const between = links.filter((l) => shown.has(l.a) && shown.has(l.b) && l.a !== l.b);
  const parentsOf = (id: number) => between.filter((l) => l.a === id && TREE_PARENT.includes(l.type)).map((l) => l.b);
  const childrenOf = (id: number) => between.filter((l) => l.b === id && TREE_PARENT.includes(l.type)).map((l) => l.a);
  const other = (id: number, types: string[]) =>
    between.filter((l) => types.includes(l.type) && (l.a === id || l.b === id)).map((l) => (l.a === id ? l.b : l.a));

  const family = new Set<number>(center);
  for (const id of center) {
    const parents = parentsOf(id);
    for (const p of parents) {
      family.add(p);
      for (const g of parentsOf(p)) family.add(g);
      for (const s of childrenOf(p)) family.add(s);
    }
    for (const l of between) if (l.a === id && l.type === 'grandparent') family.add(l.b);
    for (const s of other(id, ['sibling'])) family.add(s);
    for (const s of other(id, TREE_PARTNER)) family.add(s);
    for (const c of childrenOf(id)) family.add(c);
  }

  const people = (await db('contacts')
    .whereIn('contacts.id', [...family])
    .select('contacts.id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name', avatarColumn())
    .orderBy(['contacts.first_name', 'contacts.id'])) as {
    id: number;
    uuid: string;
    first_name: string;
    last_name: string | null;
    avatar: string | null;
  }[];
  const uuidOf = new Map(people.map((p) => [p.id, p.uuid]));
  return {
    center: center.flatMap((id) => uuidOf.get(id) ?? []),
    people: people.map((p) => ({ uuid: p.uuid, first_name: p.first_name, last_name: p.last_name, avatar: p.avatar })),
    relationships: between
      .filter((l) => family.has(l.a) && family.has(l.b))
      .map((l) => ({ a: uuidOf.get(l.a) ?? '', b: uuidOf.get(l.b) ?? '', type: l.type }))
  };
}

/** GET /api/relationships/graph */
export async function relationshipGraph(anyCtx: Ctx): Promise<RelationshipGraph> {
  const ctx = requireMember(anyCtx);
  const [selfId, people, relationships] = await Promise.all([
    getLinkedContactId(ctx.userId, ctx.tenantId) as Promise<number | null>,
    db('contacts')
      .modify(visibleContacts(ctx))
      .select(
        'contacts.id',
        'contacts.uuid',
        'contacts.first_name',
        'contacts.last_name',
        'contacts.birth_year',
        db.raw('contacts.deceased_date IS NOT NULL as deceased'),
        db.raw('YEAR(contacts.deceased_date) as death_year'),
        avatarColumn()
      )
      .orderBy('contacts.first_name') as Promise<(Omit<GraphPerson, 'deceased'> & { id: number; deceased: number })[]>,
    db('relationships as r')
      .join('relationship_types as t', 'r.relationship_type_id', 't.id')
      .join('contacts as a', 'r.contact_id', 'a.id')
      .join('contacts as b', 'r.related_contact_id', 'b.id')
      .where('r.tenant_id', ctx.tenantId)
      .modify(visibleContacts(ctx, 'a'))
      .modify(visibleContacts(ctx, 'b'))
      .select(
        'r.id',
        'a.uuid as a',
        'b.uuid as b',
        't.name as type',
        't.category',
        db.raw('r.end_date IS NOT NULL as ended'),
        'r.created_by'
      )
      .orderBy('r.id') as Promise<
      (Omit<GraphRelationship, 'ended' | 'mine'> & { ended: number; created_by: number | null })[]
    >
  ]);
  return {
    self_uuid: people.find((p) => p.id === selfId)?.uuid ?? null,
    people: people.map((p) => ({
      uuid: p.uuid,
      first_name: p.first_name,
      last_name: p.last_name,
      avatar: p.avatar,
      birth_year: p.birth_year,
      deceased: Boolean(p.deceased),
      death_year: p.death_year === null ? null : Number(p.death_year)
    })),
    relationships: relationships.map(({ created_by, ...r }) => ({
      ...r,
      ended: Boolean(r.ended),
      mine: created_by !== null && created_by === ctx.userId
    }))
  };
}
