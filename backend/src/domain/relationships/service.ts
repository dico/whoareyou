// The only code that writes relationships (domain/ownership.ts). A row
// (contact, related, type) means "related is contact's <type>"; seen from
// related, contact is their <inverse_name>. One row per pair: the same two
// people never get a second row the other way round.
//
// Relationships are how the family tree is built, so the whole family may add them: anyone
// who can see both people and has «Endre personer» ('contacts.edit', domain/auth/permissions.ts)
// at all, also «Bare egne», may relate them, whoever added the people. Changing or removing a
// relationship is for whoever added it (created_by, migration 116) or anyone with «Endre
// personer» for all; rows from before have no maker and need the latter.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { RelationshipInput, RelationshipPatch } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { findContact } from '../contacts/detail.ts';

type TypeRef = { relationship_type_id?: number | undefined; type?: string | undefined };

/** The type's id, from v1's id or v2's name; 400 if there is no such type here. */
async function typeIdOf(ctx: MemberCtx, ref: TypeRef): Promise<number> {
  const query = db('relationship_types').where((w) =>
    w.whereNull('tenant_id').orWhere('tenant_id', ctx.tenantId)
  );
  if (ref.relationship_type_id !== undefined) query.where('id', ref.relationship_type_id);
  else query.where('name', ref.type ?? '');
  const row = (await query.first('id')) as { id: number } | undefined;
  if (!row) throw new AppError('Invalid relationship type', 400);
  return row.id;
}

type RelationshipRow = { id: number; contact_id: number; related_contact_id: number; created_by: number | null };

/**
 * The relationship, if the caller may see both people (otherwise 404) and change it: they
 * added it, or may change everyone (otherwise 403).
 */
async function findRelationship(ctx: MemberCtx, id: number) {
  const rel = (await db('relationships').where({ id, tenant_id: ctx.tenantId }).first()) as
    | RelationshipRow
    | undefined;
  if (!rel) throw new NotFoundError('Relationship not found');
  const people = (await db('contacts')
    .modify(visibleContacts(ctx))
    .whereIn('contacts.id', [rel.contact_id, rel.related_contact_id])
    .select('contacts.id', 'contacts.uuid')) as { id: number; uuid: string }[];
  const uuidOf = new Map(people.map((p) => [p.id, p.uuid]));
  const a = uuidOf.get(rel.contact_id);
  const b = uuidOf.get(rel.related_contact_id);
  if (!a || !b) throw new NotFoundError('Relationship not found');
  await requirePermission(ctx, 'contacts.edit', rel);
  return { rel, uuids: [a, b] as const };
}

/** POST /api/relationships */
export async function addRelationship(anyCtx: Ctx, input: RelationshipInput): Promise<{ id: number }> {
  const ctx = requireMember(anyCtx);
  const [contact, related] = await Promise.all([
    findContact(ctx, input.contact_uuid),
    findContact(ctx, input.related_contact_uuid)
  ]);
  if (contact.id === related.id) throw new AppError('Cannot create relationship with self');
  // Asked in general: «Bare egne» is enough to relate any two people the caller can see.
  await requirePermission(ctx, 'contacts.edit');
  const typeId = await typeIdOf(ctx, input);

  return withTx(ctx, async (tx, emit) => {
    const existing = await tx('relationships')
      .where({ tenant_id: ctx.tenantId })
      .where((w) =>
        w
          .where({ contact_id: contact.id, related_contact_id: related.id })
          .orWhere({ contact_id: related.id, related_contact_id: contact.id })
      )
      .first('id');
    if (existing) throw new AppError('Relationship already exists', 409);

    const [id] = await tx('relationships').insert({
      tenant_id: ctx.tenantId,
      contact_id: contact.id,
      related_contact_id: related.id,
      relationship_type_id: typeId,
      notes: input.notes ?? null,
      start_date: input.start_date ?? null,
      end_date: input.end_date ?? null,
      created_by: ctx.userId
    });
    emit('relationship.changed', { uuids: [contact.uuid, related.uuid] });
    return { id: id as number };
  });
}

/** PUT /api/relationships/:id */
export async function updateRelationship(anyCtx: Ctx, id: number, patch: RelationshipPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const { rel, uuids } = await findRelationship(ctx, id);
  const changes: Record<string, unknown> = {};
  if (patch.relationship_type_id !== undefined || patch.type !== undefined) {
    changes.relationship_type_id = await typeIdOf(ctx, patch);
  }
  if (patch.notes !== undefined) changes.notes = patch.notes;
  if (patch.start_date !== undefined) changes.start_date = patch.start_date;
  if (patch.end_date !== undefined) changes.end_date = patch.end_date;
  if (patch.swap) {
    changes.contact_id = rel.related_contact_id;
    changes.related_contact_id = rel.contact_id;
  }
  if (!Object.keys(changes).length) return;
  await withTx(ctx, async (tx, emit) => {
    await tx('relationships').where({ id: rel.id }).update(changes);
    emit('relationship.changed', { uuids });
  });
}

/** DELETE /api/relationships/:id */
export async function removeRelationship(anyCtx: Ctx, id: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const { rel, uuids } = await findRelationship(ctx, id);
  await withTx(ctx, async (tx, emit) => {
    await tx('relationships').where({ id: rel.id }).del();
    emit('relationship.changed', { uuids });
  });
}

/** Every relationship to or from a person, in the caller's transaction (deleted for good, domain/contacts/bin.ts). */
export async function removeAllRelationships(tx: Knex.Transaction, contactId: number): Promise<void> {
  await tx('relationships').where({ contact_id: contactId }).orWhere({ related_contact_id: contactId }).del();
}
