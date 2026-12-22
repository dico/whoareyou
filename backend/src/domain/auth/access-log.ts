// The access log for admins (S-10): what one account, AI token or portal guest read in a
// period, for the app to save as CSV. The rows are written by http/access-log.ts and
// platform/access-log.ts; docs/security.md «Access log».
//
// - A system admin sees every household (Systemadministrasjon → Logg).
// - A household admin sees their own household only (Husstand → Sikkerhet): only its
//   accounts, tokens and guests can be picked, and only rows in this household are given.
// - An account's rows include its AI tokens' calls; the `token` column says which.
import type { Knex } from 'knex';
import type {
  AccessLogActor,
  AccessLogActors,
  AccessLogExport,
  AccessLogQuery,
  AccessLogRow
} from '../../contracts.ts';
import { db } from '../../db.js';
import { flushAccessLog } from '../../platform/access-log.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { householdUserIds, requireAdmin } from './household.ts';
import { requireSystemAdmin } from './system.ts';

export type AccessLogScope = 'system' | 'household';

/** At most this many rows in one export; `truncated` says when there were more. */
export const MAX_ROWS = 50_000;

/**
 * The household the caller may read, or null for every household (a system admin); 403 for
 * anyone else. The route calls it before it reads the query, and each function here again.
 */
export async function accessLogHousehold(anyCtx: Ctx, scope: AccessLogScope): Promise<number | null> {
  if (scope === 'system') {
    await requireSystemAdmin(anyCtx);
    return null;
  }
  return (await requireAdmin(anyCtx)).tenantId;
}

type Person = { first_name: string | null; last_name: string | null; email: string | null };
const nameOf = (p: Person) => [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || p.email || '—';

const byName = (a: AccessLogActor, b: AccessLogActor) => a.name.localeCompare(b.name, 'nb');

/** GET /api/system/access-log/actors, GET /api/auth/tenant/access-log/actors */
export async function accessLogActors(anyCtx: Ctx, scope: AccessLogScope): Promise<AccessLogActors> {
  const tenantId = await accessLogHousehold(anyCtx, scope);
  const inHousehold = (q: Knex.QueryBuilder, column: string) => {
    if (tenantId !== null) q.where(column, tenantId);
    return q;
  };

  const userQuery = db('users as u')
    .leftJoin('tenants as t', 't.id', 'u.tenant_id')
    .select('u.uuid', 'u.first_name', 'u.last_name', 'u.email', 't.name as household');
  if (tenantId !== null) userQuery.whereIn('u.id', await householdUserIds(tenantId));
  const users = (await userQuery) as (Person & { uuid: string; household: string | null })[];

  const tokens = (await inHousehold(
    db('api_tokens as k')
      .join('users as u', 'u.id', 'k.user_id')
      .leftJoin('tenants as t', 't.id', 'k.tenant_id')
      .select('k.uuid', 'k.name', 'u.first_name', 'u.last_name', 'u.email', 't.name as household'),
    'k.tenant_id'
  )) as (Person & { uuid: string; name: string; household: string | null })[];

  const guests = (await inHousehold(
    db('portal_guests as g')
      .leftJoin('tenants as t', 't.id', 'g.tenant_id')
      .select('g.uuid', 'g.display_name', 't.name as household'),
    'g.tenant_id'
  )) as { uuid: string; display_name: string; household: string | null }[];

  const where = (household: string | null) => (tenantId === null ? household : null);
  const detail = (...parts: (string | null)[]) => parts.filter(Boolean).join(' · ') || null;
  return {
    actors: [
      ...users
        .map((u): AccessLogActor => ({ kind: 'user', id: u.uuid, name: nameOf(u), detail: where(u.household) }))
        .sort(byName),
      ...tokens
        .map(
          (k): AccessLogActor => ({
            kind: 'token',
            id: k.uuid,
            name: k.name,
            detail: detail(nameOf(k), where(k.household))
          })
        )
        .sort(byName),
      ...guests
        .map(
          (g): AccessLogActor => ({ kind: 'guest', id: g.uuid, name: g.display_name, detail: where(g.household) })
        )
        .sort(byName)
    ]
  };
}

/** The picked account, token or guest as the column and id to filter on; 404 outside the scope. */
async function readerOf(query: AccessLogQuery, tenantId: number | null): Promise<{ column: string; id: number }> {
  if (query.kind === 'user') {
    const user = (await db('users').where({ uuid: query.id }).first('id')) as { id: number } | undefined;
    if (!user || (tenantId !== null && !(await householdUserIds(tenantId)).includes(user.id))) {
      throw new NotFoundError('Account not found');
    }
    return { column: 'a.user_id', id: user.id };
  }
  const table = query.kind === 'token' ? 'api_tokens' : 'portal_guests';
  const row = (await db(table).where({ uuid: query.id }).first('id', 'tenant_id')) as
    | { id: number; tenant_id: number }
    | undefined;
  if (!row || (tenantId !== null && row.tenant_id !== tenantId)) {
    throw new NotFoundError(query.kind === 'token' ? 'Token not found' : 'Guest not found');
  }
  return { column: query.kind === 'token' ? 'a.api_token_id' : 'a.portal_guest_id', id: row.id };
}

/** «uuid=3f2a…, id=12» from the stored params. */
function idsText(raw: unknown): string {
  let params: unknown = raw;
  if (typeof raw === 'string') {
    try {
      params = JSON.parse(raw);
    } catch {
      return '';
    }
  }
  if (!params || typeof params !== 'object') return '';
  return Object.entries(params as Record<string, unknown>)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');
}

type Row = {
  created_at: Date | string;
  method: string;
  route: string;
  params: unknown;
  status: number;
  row_count: number | null;
  ip_address: string | null;
  country: string | null;
  device: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  token_name: string | null;
  guest_name: string | null;
  household: string | null;
};

/** GET /api/system/access-log, GET /api/auth/tenant/access-log */
export async function accessLogExport(
  anyCtx: Ctx,
  scope: AccessLogScope,
  query: AccessLogQuery
): Promise<AccessLogExport> {
  const tenantId = await accessLogHousehold(anyCtx, scope);
  const reader = await readerOf(query, tenantId);
  await flushAccessLog();

  const q = db('access_log as a')
    .leftJoin('users as u', 'u.id', 'a.user_id')
    .leftJoin('api_tokens as k', 'k.id', 'a.api_token_id')
    .leftJoin('portal_guests as g', 'g.id', 'a.portal_guest_id')
    .leftJoin('tenants as t', 't.id', 'a.tenant_id')
    .where(reader.column, reader.id)
    .where('a.created_at', '>=', new Date(query.from))
    .where('a.created_at', '<', new Date(query.to))
    .orderBy('a.id')
    .limit(MAX_ROWS + 1)
    .select(
      'a.created_at',
      'a.method',
      'a.route',
      'a.params',
      'a.status',
      'a.row_count',
      'a.ip_address',
      'a.country',
      'a.device',
      'u.first_name',
      'u.last_name',
      'u.email',
      'k.name as token_name',
      'g.display_name as guest_name',
      't.name as household'
    );
  if (tenantId !== null) q.where('a.tenant_id', tenantId);
  const rows = (await q) as Row[];

  return {
    rows: rows.slice(0, MAX_ROWS).map(
      (r): AccessLogRow => ({
        at: new Date(r.created_at).toISOString(),
        user: r.first_name || r.last_name || r.email ? nameOf(r) : null,
        token: r.token_name,
        guest: r.guest_name,
        household: r.household,
        method: r.method,
        route: r.route,
        ids: idsText(r.params),
        status: r.status,
        rows: r.row_count,
        ip: r.ip_address,
        country: r.country,
        device: r.device
      })
    ),
    truncated: rows.length > MAX_ROWS
  };
}
