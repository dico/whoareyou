// Reading relationships. The tree (v2) gets everyone and every relationship
// the caller can see in one answer, and lays out each view itself.
import { db } from '../../db.js';
import type { GraphPerson, GraphRelationship, RelationshipGraph } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { getLinkedContactId } from '../../utils/tenant.js';
import { requireMember, visibleContacts } from '../contacts/access.ts';
import { avatarColumn } from '../contacts/queries.ts';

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
