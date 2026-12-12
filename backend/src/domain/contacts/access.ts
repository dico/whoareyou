// Who may see which people (docs/conventions.md, One place per thing: the one place for contact
// visibility). Services and queries in every area use these modifiers instead
// of writing their own WHERE clauses.
import type { Knex } from 'knex';
import type { Ctx } from '../../platform/ctx.ts';
import { ForbiddenError } from '../../platform/errors.ts';

/** A ctx acting for a member of the family: a signed-in user or their API token. */
export type MemberCtx = Ctx & { readonly userId: number };

/** People are for members only; portal guests and timed jobs get their own doors. */
export function requireMember(ctx: Ctx): MemberCtx {
  if (ctx.userId === null || (ctx.actor !== 'user' && ctx.actor !== 'apiToken')) {
    throw new ForbiddenError();
  }
  return ctx as MemberCtx;
}

/**
 * Contacts the caller may see: the tenant's, not deleted, shared with the
 * family ('shared' or 'family', as in v1) or created by the caller, and
 * sensitive ones only in sensitive mode.
 */
export function visibleContacts(ctx: Ctx, table = 'contacts') {
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId).whereNull(`${table}.deleted_at`);
    seenBy(ctx, table)(query);
  };
}

/**
 * People in the bin the caller may see, by the same rule as when they were not deleted:
 * nobody restores or deletes for good someone they could not see (domain/contacts/bin.ts).
 */
export function contactsInBin(ctx: Ctx, table = 'contacts') {
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId).whereNotNull(`${table}.deleted_at`);
    seenBy(ctx, table)(query);
  };
}

/** Shared with the family or made by the caller, and sensitive ones only in sensitive mode. */
function seenBy(ctx: Ctx, table: string) {
  return (query: Knex.QueryBuilder) => {
    query.where((w) => {
      w.whereIn(`${table}.visibility`, ['shared', 'family']);
      if (ctx.userId !== null) w.orWhere(`${table}.created_by`, ctx.userId);
    });
    if (!ctx.showSensitive) query.where(`${table}.is_sensitive`, false);
  };
}
