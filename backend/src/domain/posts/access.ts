// Which posts the caller may see. Until domain/posts is built (phase 4) this
// wraps v1's filters (utils/visibility.js and utils/sensitive.js) so code that
// takes a ctx can use them; phase 4 moves the rules here.
import type { Knex } from 'knex';
import type { MemberCtx } from '../contacts/access.ts';
import { filterSensitivePosts } from '../../utils/sensitive.js';
import { filterVisiblePosts } from '../../utils/visibility.js';

export function visiblePosts(ctx: MemberCtx, table = 'posts') {
  const req = {
    user: { id: ctx.userId, tenantId: ctx.tenantId },
    tenantId: ctx.tenantId,
    showSensitive: ctx.showSensitive
  };
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId).whereNull(`${table}.deleted_at`);
    query.modify(filterVisiblePosts(req, table)).modify(filterSensitivePosts(req, table));
  };
}
