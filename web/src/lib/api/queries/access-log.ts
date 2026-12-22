import { queryOptions } from '@tanstack/svelte-query';
import { AccessLogActors, AccessLogExport, type AccessLogQuery } from '#contracts';
import { apiGet } from '../client.ts';

// The access log (S-10): what an account, AI token or portal guest read. A system admin
// reads every household (/system), a household admin their own (/auth/tenant). The rows are
// fetched when «Last ned CSV» is pressed, not kept in the cache.

export type AccessLogScope = 'system' | 'household';

const base = (scope: AccessLogScope) =>
  scope === 'system' ? '/system/access-log' : '/auth/tenant/access-log';

/** Who can be picked. */
export const accessLogActorsQuery = (scope: AccessLogScope) =>
  queryOptions({
    queryKey: [scope === 'system' ? 'system' : 'household', 'access-log', 'actors'] as const,
    queryFn: ({ signal }) => apiGet(`${base(scope)}/actors`, AccessLogActors, { signal })
  });

/** The rows for one account, token or guest and period. */
export function fetchAccessLog(
  scope: AccessLogScope,
  query: AccessLogQuery
): Promise<AccessLogExport> {
  return apiGet(`${base(scope)}?${new URLSearchParams(query).toString()}`, AccessLogExport);
}
