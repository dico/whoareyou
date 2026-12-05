// Who sees which gift (docs/v2-plan.md §5.1), the same rule v1 had: a private
// gift (an idea, by default) is seen only by whoever made it. A shared gift is
// seen by the family, except by its recipient until it is given, so the
// surprise holds. Gifts the family got are history and are always shown.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import { getLinkedContactId } from '../../utils/tenant.js';
import type { MemberCtx } from '../contacts/access.ts';

/** The caller's own contact in the tenant, or null. */
export async function selfContactId(ctx: MemberCtx): Promise<number | null> {
  return (await getLinkedContactId(ctx.userId, ctx.tenantId)) as number | null;
}

/** Gifts the caller may see. `selfId` is the caller's contact (selfContactId). */
export function visibleOrders(ctx: MemberCtx, selfId: number | null, table = 'gift_orders') {
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId);
    query.where((w) => {
      w.where((own) => own.where(`${table}.visibility`, 'private').where(`${table}.created_by`, ctx.userId));
      w.orWhere((shared) => {
        shared.whereIn(`${table}.visibility`, ['shared', 'family']);
        if (selfId !== null) {
          shared.whereNotExists(
            db('gift_order_participants as surprise')
              .select(db.raw('1'))
              .whereRaw(`surprise.order_id = ${table}.id`)
              .where('surprise.role', 'recipient')
              .where('surprise.contact_id', selfId)
              .whereRaw(`${table}.order_type = 'outgoing'`)
              .whereRaw(`${table}.status <> 'given'`)
          );
        }
      });
    });
  };
}

/**
 * The family's own contacts: members with a login and those without (small
 * children), as /api/auth/household lists them. A gift from one of them is
 * «fra dere».
 */
export async function familyContactIds(ctx: MemberCtx): Promise<Set<number>> {
  const rows = (await db('tenant_members')
    .join('users', 'users.id', 'tenant_members.user_id')
    .where('tenant_members.tenant_id', ctx.tenantId)
    .whereNotNull('tenant_members.linked_contact_id')
    .where((q) => q.where('users.is_active', true).orWhereNull('users.email'))
    .select('tenant_members.linked_contact_id as id')) as { id: number }[];
  return new Set(rows.map((r) => r.id));
}
