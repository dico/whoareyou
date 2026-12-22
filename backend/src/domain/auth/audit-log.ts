// Systemadministrasjon → Logg (system admins only): who signed in, from where and on what,
// what people and AI keys did, what was refused, and what in the last 7 days is worth a
// look. Read from audit_log (utils/audit.js; the writes come from http/activity-log.ts).
// Also each user's own sign-ins (loginHistory), on their Sikkerhet page.
//
// - Countries come from ip_geo_cache, looked up (at most LOOKUPS per page) with the
//   ipgeolocation.io key from «IP og land» when an address is not there yet. Without a key,
//   only the local network is known.
// - Home is the country whitelist, else Norway: a sign-in or an AI request from elsewhere is
//   marked, and listed under the flags.
// - Details are filtered to plain facts (DETAIL_KEYS); a session's refresh token, or anything
//   else, never reaches the page.
import type { Knex } from 'knex';
import type {
  AuditEntry,
  AuditFlag,
  AuditKind,
  AuditLog,
  AuditQuery,
  AuditSummary,
  LoginHistory
} from '../../contracts.ts';
import { db } from '../../db.js';
import type { Ctx } from '../../platform/ctx.ts';
import { getCountryForIp, isLocalIp } from '../../services/geolocation.js';
import { parseDevice } from '../../utils/session.js';
import { getSetting } from '../../utils/settings.js';
import { requireUser } from './account.ts';
import { requireSystemAdmin } from './system.ts';

const PAGE = 50;
const LOOKUPS = 15;
const DAYS = 7;

const DETAIL_KEYS = new Set([
  'method',
  'path',
  'status',
  'reason',
  'email',
  'trusted',
  'role',
  'scope',
  'name',
  'configured',
  'login_notify',
  'enabled',
  'area',
  'count',
  'guests',
  'type',
  'encrypted',
  'household'
]);

/** The kind of an action (the filter), by its first part or the whole. */
export function kindOf(action: string): AuditKind {
  if (action.startsWith('api_token.')) return 'ai';
  if (action.startsWith('system.')) return 'system';
  if (action === 'activity.write') return 'activity';
  if (/^(member|household|circle|export|signage)\./.test(action)) return 'household';
  if (/^portal\.(guest|link|session)\./.test(action)) return 'household';
  if (
    /^(login|portal\.log|password\.reset|tenant\.switch|session\.(left_trusted_network|refresh_reuse))/.test(action)
  ) {
    return 'signin';
  }
  return 'security';
}

const ACTIONS_OF: Record<AuditKind, (q: Knex.QueryBuilder) => void> = {
  ai: (q) => q.where('a.action', 'like', 'api\\_token.%'),
  system: (q) => q.where('a.action', 'like', 'system.%'),
  activity: (q) => q.where('a.action', 'activity.write'),
  household: (q) =>
    q.where((w: Knex.QueryBuilder) =>
      w
        .where('a.action', 'like', 'member.%')
        .orWhere('a.action', 'like', 'household.%')
        .orWhere('a.action', 'like', 'circle.%')
        .orWhere('a.action', 'like', 'export.%')
        .orWhere('a.action', 'like', 'signage.%')
        .orWhere('a.action', 'like', 'portal.guest.%')
        .orWhere('a.action', 'like', 'portal.link.%')
        .orWhere('a.action', 'like', 'portal.session.%')
    ),
  signin: (q) =>
    q.where((w: Knex.QueryBuilder) =>
      w
        .where('a.action', 'like', 'login.%')
        .orWhere('a.action', 'like', 'password.reset.%')
        .orWhereIn('a.action', [
          'tenant.switch',
          'session.left_trusted_network',
          'session.refresh_reuse',
          'portal.login',
          'portal.login_fail',
          'portal.logout'
        ])
    ),
  security: (q) =>
    q.where((w: Knex.QueryBuilder) =>
      w
        .whereIn('a.action', [
          'password.change',
          'session.revoke',
          'session.revoke_all',
          'access.blocked',
          'request.denied'
        ])
        .orWhere('a.action', 'like', 'twofa.%')
        .orWhere('a.action', 'like', 'passkey.%')
    )
};

const BAD = new Set(['login.fail', 'access.blocked', 'session.refresh_reuse', 'api_token.denied', 'request.denied']);
const WARN = new Set([
  'twofa.disable',
  'passkey.remove',
  'password.reset.request',
  'password.reset.apply',
  'session.left_trusted_network',
  'system.access.update',
  'system.password.reset',
  'export.start',
  'export.download',
  'session.revoke_all'
]);

/** Shown as a problem with ?problems=1. */
const PROBLEM_ACTIONS = [...BAD, ...WARN];

export function toneOf(
  action: string,
  details: Record<string, unknown>,
  foreign: boolean
): AuditEntry['tone'] {
  if (BAD.has(action)) return 'bad';
  const status = typeof details.status === 'number' ? details.status : 0;
  if (status >= 500) return 'bad';
  if (WARN.has(action) || foreign) return 'warn';
  if (action === 'login.success') return 'ok';
  return 'none';
}

function cleanDetails(raw: unknown): AuditEntry['details'] {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== 'object') return {};
  const out: AuditEntry['details'] = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (!DETAIL_KEYS.has(key)) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 200);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) out[key] = value;
  }
  return out;
}

/** «Chrome 131 on Windows 10»; a client without a browser (a script, an agent) by its own name. */
export function deviceOf(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const parsed = parseDevice(userAgent) as string;
  if (parsed !== 'Unknown device') return parsed;
  return userAgent.split(/[\s(]/)[0]?.slice(0, 60) || null;
}

/** Countries for addresses: the cache first, then up to `lookups` lookups. */
async function placesFor(ips: Iterable<string>, lookups: number): Promise<Map<string, AuditEntry['place']>> {
  const places = new Map<string, AuditEntry['place']>();
  const unknown: string[] = [];
  for (const ip of new Set(ips)) {
    if (isLocalIp(ip)) places.set(ip, { local: true, country: null });
    else unknown.push(ip);
  }
  if (!unknown.length) return places;
  const cached = (await db('ip_geo_cache').whereIn('ip', unknown).select('ip', 'country_code')) as {
    ip: string;
    country_code: string | null;
  }[];
  for (const row of cached) places.set(row.ip, { local: false, country: row.country_code });
  let left = lookups;
  for (const ip of unknown) {
    if (places.has(ip)) continue;
    let country: string | null = null;
    if (left > 0) {
      left--;
      country = ((await getCountryForIp(ip).catch(() => null)) as string | null) ?? null;
    }
    places.set(ip, { local: false, country: country === 'LOCAL' ? null : country });
  }
  return places;
}

async function homeCountries(): Promise<string[]> {
  const list = ((await getSetting('login_country_whitelist', '')) as string | null) ?? '';
  const codes = list
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  return codes.length ? codes : ['NO'];
}

const isForeign = (place: AuditEntry['place'], home: readonly string[]) =>
  !!place && !place.local && !!place.country && !home.includes(place.country);

type Row = {
  id: number;
  created_at: Date | string;
  action: string;
  details: unknown;
  ip_address: string | null;
  user_agent: string | null;
  user_uuid: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  household: string | null;
};

const iso = (d: Date | string) => new Date(d).toISOString();
const nameOf = (r: { first_name: string | null; last_name: string | null }) =>
  [r.first_name, r.last_name].filter(Boolean).join(' ').trim();

async function summary(home: string[]): Promise<AuditSummary> {
  const since = new Date(Date.now() - DAYS * 86_400_000);
  const counts = (await db('audit_log')
    .where('created_at', '>=', since)
    .whereIn('action', [
      'login.success',
      'login.fail',
      'access.blocked',
      'request.denied',
      'activity.write',
      'api_token.read',
      'api_token.write'
    ])
    .groupBy('action')
    .select('action', db.raw('COUNT(*) as n'))) as { action: string; n: number | string }[];
  const n = (action: string) => Number(counts.find((c) => c.action === action)?.n ?? 0);

  // Where sign-ins and AI requests came from: per address, then per country.
  const byIp = (await db('audit_log')
    .where('created_at', '>=', since)
    .whereIn('action', ['login.success', 'api_token.read', 'api_token.write'])
    .whereNotNull('ip_address')
    .groupBy('ip_address', 'user_id')
    .select('ip_address', 'user_id', db.raw('COUNT(*) as n'), db.raw('MAX(created_at) as last_at'))) as {
    ip_address: string;
    user_id: number | null;
    n: number | string;
    last_at: Date | string;
  }[];
  const places = await placesFor(
    byIp.map((r) => r.ip_address),
    LOOKUPS
  );
  const perCountry = new Map<string, number>();
  for (const r of byIp) {
    const country = places.get(r.ip_address)?.country;
    if (country) perCountry.set(country, (perCountry.get(country) ?? 0) + Number(r.n));
  }

  const users = new Map(
    (
      (await db('users').select('id', 'uuid', 'first_name', 'last_name')) as {
        id: number;
        uuid: string;
        first_name: string | null;
        last_name: string | null;
      }[]
    ).map((u) => [u.id, { uuid: u.uuid, name: nameOf(u) || '—' }])
  );
  const flags: AuditFlag[] = [];
  const flag = (f: Partial<AuditFlag> & Pick<AuditFlag, 'kind' | 'count' | 'last_at'>) =>
    flags.push({ ip: null, country: null, user: null, token: null, ...f });

  for (const r of byIp) {
    const place = places.get(r.ip_address) ?? null;
    if (!isForeign(place, home)) continue;
    flag({
      kind: 'foreign',
      count: Number(r.n),
      last_at: iso(r.last_at),
      ip: r.ip_address,
      country: place?.country ?? null,
      user: r.user_id ? (users.get(r.user_id) ?? null) : null
    });
  }

  const dayAgo = new Date(Date.now() - 86_400_000);
  const failed = (await db('audit_log')
    .where('created_at', '>=', dayAgo)
    .where('action', 'login.fail')
    .groupBy('ip_address')
    .havingRaw('COUNT(*) >= 5')
    .select('ip_address', db.raw('COUNT(*) as n'), db.raw('MAX(created_at) as last_at'))) as {
    ip_address: string | null;
    n: number | string;
    last_at: Date | string;
  }[];
  const failedPlaces = await placesFor(
    failed.flatMap((r) => (r.ip_address ? [r.ip_address] : [])),
    5
  );
  for (const r of failed) {
    flag({
      kind: 'failed_logins',
      count: Number(r.n),
      last_at: iso(r.last_at),
      ip: r.ip_address,
      country: (r.ip_address && failedPlaces.get(r.ip_address)?.country) || null
    });
  }

  const grouped = async (action: string, by: 'user_id' | 'ip_address' | 'entity_id') =>
    (await db('audit_log')
      .where('created_at', '>=', since)
      .where('action', action)
      .groupBy(by)
      .select(`${by} as k`, db.raw('COUNT(*) as n'), db.raw('MAX(created_at) as last_at'))
      .orderBy('n', 'desc')
      .limit(5)) as { k: number | string | null; n: number | string; last_at: Date | string }[];

  for (const r of await grouped('session.refresh_reuse', 'user_id')) {
    flag({
      kind: 'refresh_reuse',
      count: Number(r.n),
      last_at: iso(r.last_at),
      user: r.k ? (users.get(Number(r.k)) ?? null) : null
    });
  }
  const tokens = new Map(
    ((await db('api_tokens').select('id', 'name')) as { id: number; name: string }[]).map((t) => [t.id, t.name])
  );
  for (const r of await grouped('api_token.denied', 'entity_id')) {
    flag({
      kind: 'token_denied',
      count: Number(r.n),
      last_at: iso(r.last_at),
      token: r.k ? (tokens.get(Number(r.k)) ?? null) : null
    });
  }
  for (const r of await grouped('request.denied', 'user_id')) {
    flag({
      kind: 'denied',
      count: Number(r.n),
      last_at: iso(r.last_at),
      user: r.k ? (users.get(Number(r.k)) ?? null) : null
    });
  }
  const blocked = await grouped('access.blocked', 'ip_address');
  const blockedPlaces = await placesFor(
    blocked.flatMap((r) => (typeof r.k === 'string' ? [r.k] : [])),
    5
  );
  for (const r of blocked) {
    const ip = typeof r.k === 'string' ? r.k : null;
    flag({
      kind: 'blocked',
      count: Number(r.n),
      last_at: iso(r.last_at),
      ip,
      country: (ip && blockedPlaces.get(ip)?.country) || null
    });
  }

  return {
    days: DAYS,
    signins: n('login.success'),
    failed: n('login.fail'),
    blocked: n('access.blocked'),
    denied: n('request.denied'),
    writes: n('activity.write'),
    ai_requests: n('api_token.read') + n('api_token.write'),
    countries: [...perCountry]
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count),
    home,
    geo: Boolean(await getSetting('ipgeo_api_key', '')),
    flags: flags.sort((a, b) => b.last_at.localeCompare(a.last_at))
  };
}

const HISTORY = 30;
const HISTORY_DAYS = 90;
const HISTORY_LOOKUPS = 5;

/**
 * GET /api/auth/login-history (Innstillinger → Sikkerhet): the user's own sign-ins and failed
 * attempts in the last 90 days, newest first, at most 30. Only rows with their own user id;
 * an attempt with an address that has no account has none, so nobody sees another's.
 */
export async function loginHistory(anyCtx: Ctx): Promise<LoginHistory> {
  const ctx = requireUser(anyCtx);
  const rows = (await db('audit_log')
    .where({ user_id: ctx.userId })
    .whereIn('action', ['login.success', 'login.fail'])
    .where('created_at', '>=', new Date(Date.now() - HISTORY_DAYS * 86_400_000))
    .orderBy('id', 'desc')
    .limit(HISTORY)
    .select('created_at', 'action', 'details', 'ip_address', 'user_agent')) as Pick<
    Row,
    'created_at' | 'action' | 'details' | 'ip_address' | 'user_agent'
  >[];
  const places = await placesFor(
    rows.flatMap((r) => (r.ip_address ? [r.ip_address] : [])),
    HISTORY_LOOKUPS
  );
  return {
    attempts: rows.map((r) => {
      const details = cleanDetails(r.details);
      const ok = r.action === 'login.success';
      return {
        at: iso(r.created_at),
        ok,
        method: ok && typeof details.method === 'string' ? details.method : null,
        reason: !ok && typeof details.reason === 'string' ? details.reason : null,
        ip_address: r.ip_address,
        place: r.ip_address ? (places.get(r.ip_address) ?? null) : null,
        device: deviceOf(r.user_agent)
      };
    })
  };
}

/** GET /api/system/audit */
export async function auditLog(anyCtx: Ctx, query: AuditQuery): Promise<AuditLog> {
  await requireSystemAdmin(anyCtx);
  const home = await homeCountries();

  const q = db('audit_log as a')
    .leftJoin('users as u', 'u.id', 'a.user_id')
    .leftJoin('tenants as t', 't.id', 'a.tenant_id')
    .leftJoin('api_tokens as k', function joinToken(this: Knex.JoinClause) {
      this.on('k.id', '=', 'a.entity_id').andOnVal('a.entity_type', '=', 'api_token');
    })
    .select(
      'a.id',
      'a.created_at',
      'a.action',
      'a.details',
      'a.ip_address',
      'a.user_agent',
      'u.uuid as user_uuid',
      'u.first_name',
      'u.last_name',
      'u.email',
      't.name as household',
      'k.name as token_name'
    )
    .orderBy('a.id', 'desc')
    .limit(PAGE + 1);
  if (query.before) q.where('a.id', '<', query.before);
  if (query.kind) ACTIONS_OF[query.kind](q);
  if (query.user) q.where('u.uuid', query.user);
  if (query.ip) q.where('a.ip_address', 'like', `${query.ip.replace(/[\\%_]/g, '\\$&')}%`);
  if (query.problems) {
    q.where((w: Knex.QueryBuilder) =>
      w.whereIn('a.action', PROBLEM_ACTIONS).orWhere((x: Knex.QueryBuilder) =>
        x.where('a.action', 'activity.write').whereRaw("JSON_EXTRACT(a.details, '$.status') >= 500")
      )
    );
  }

  const rows = (await q) as (Row & { token_name: string | null })[];
  const page = rows.slice(0, PAGE);
  const places = await placesFor(
    page.flatMap((r) => (r.ip_address ? [r.ip_address] : [])),
    LOOKUPS
  );

  const entries: AuditEntry[] = page.map((r) => {
    const details = cleanDetails(r.details);
    const place = r.ip_address ? (places.get(r.ip_address) ?? null) : null;
    const foreign = isForeign(place, home) && (r.action === 'login.success' || r.action.startsWith('api_token.'));
    return {
      id: r.id,
      at: iso(r.created_at),
      action: r.action,
      kind: kindOf(r.action),
      tone: toneOf(r.action, details, foreign),
      user: r.user_uuid ? { uuid: r.user_uuid, name: nameOf(r) || r.email || '—', email: r.email } : null,
      // A deleted household's name was kept in the row (utils/audit.js keepWhoInAudit).
      household: r.household ?? (typeof details.household === 'string' ? details.household : null),
      ip: r.ip_address,
      place,
      device: deviceOf(r.user_agent),
      token: r.token_name,
      details
    };
  });

  const people = (
    (await db('users').select('uuid', 'first_name', 'last_name', 'email')) as {
      uuid: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
    }[]
  )
    .map((u) => ({ uuid: u.uuid, name: nameOf(u) || u.email || '—' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'nb'));

  return {
    entries,
    next: rows.length > PAGE ? (page.at(-1)?.id ?? null) : null,
    summary: query.before ? null : await summary(home),
    people
  };
}
