// The access log (S-10, platform/access-log.ts): every call with a login, an AI token or a
// portal guest gives one row when it is answered: who, household, method, the route's
// pattern (/api/contacts/:uuid) and the ids in the address, status, the row count of a
// list, address and browser. Never the body and never the query string. docs/security.md
// «Access log».
//
// Left out:
// - /api/health* and anything without a login (nothing to tie it to).
// - /api/events: the realtime stream carries no data (the client refetches through the API,
//   and those calls are logged).
// - Files under /uploads and the info screen's pictures: one page loads dozens, and the
//   call that listed them (the post, the album) is logged already. This middleware sits
//   on /api only.
import type { Request, RequestHandler, Response } from 'express';
import { deviceOf } from '../domain/auth/audit-log.ts';
import { recordAccess } from '../platform/access-log.ts';
import { getClientIp } from '../utils/ip.js';
import { pathShape } from './rate-watch.ts';

const SKIP = [/^\/api\/health(?:[/?]|$)/, /^\/api\/events(?:[/?]|$)/, /^\/api\/signage\/(?:feed|media)\//];

type Seen = { base: string; route: string | null; params: Record<string, unknown> | null };

/**
 * Follows which route answers a request. Express sets `req.route` and then `req.params`
 * when a route matches, and puts the router's `baseUrl` and `params` back when the request
 * leaves the router (as an error does), so both are noted the moment the route matches.
 */
export function watchRoute(req: Request): Seen {
  const seen: Seen = { base: '', route: null, params: null };
  const target = req as unknown as Record<string, unknown>;
  let route: unknown = target.route;
  let params: unknown = target.params;
  let fresh = false;
  Object.defineProperty(req, 'route', {
    configurable: true,
    enumerable: true,
    get: () => route,
    set(value: unknown) {
      if (value === route) return;
      route = value;
      const path = (value as { path?: unknown } | undefined)?.path;
      seen.base = req.baseUrl ?? '';
      seen.route = typeof path === 'string' ? path : null;
      fresh = true;
    }
  });
  Object.defineProperty(req, 'params', {
    configurable: true,
    enumerable: true,
    get: () => params,
    set(value: unknown) {
      params = value;
      if (fresh) {
        seen.params = value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
        fresh = false;
      }
    }
  });
  return seen;
}

/** The pattern that answered («/api/contacts/:uuid»), or the address's shape when none did. */
export function patternOf(seen: Seen, originalUrl: string): string {
  if (seen.route === null) return pathShape(originalUrl);
  const full = seen.base + (seen.route === '/' && seen.base ? '' : seen.route);
  return full || '/';
}

/** The ids in the address, as short strings. */
export function idsOf(params: Record<string, unknown> | null): Record<string, string> | null {
  if (!params) return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    out[key.slice(0, 40)] = (Array.isArray(value) ? value.join('/') : String(value)).slice(0, 100);
  }
  return Object.keys(out).length ? out : null;
}

/**
 * How many rows a list answer held: an array, or an object's `total`, or its one array.
 * null for anything else (a profile with many small arrays is not a list).
 */
export function rowsOf(body: unknown): number | null {
  if (Array.isArray(body)) return body.length;
  if (!body || typeof body !== 'object') return null;
  const total = (body as { total?: unknown }).total;
  if (typeof total === 'number' && Number.isFinite(total) && total >= 0) return Math.floor(total);
  const arrays = Object.values(body).filter(Array.isArray);
  return arrays.length === 1 ? arrays[0]!.length : null;
}

// One parsed browser per user agent: there are only a handful.
const devices = new Map<string, string | null>();
function device(userAgent: string | undefined): string | null {
  if (!userAgent) return null;
  let known = devices.get(userAgent);
  if (known === undefined) {
    if (devices.size > 500) devices.clear();
    known = deviceOf(userAgent.slice(0, 500));
    devices.set(userAgent, known);
  }
  return known;
}

type Signed = Request & {
  user?: { id: number; tenantId?: number };
  tenantId?: number;
  apiToken?: { id: number };
  portal?: { guestId: number; tenantId: number };
};

export const accessLog: RequestHandler = (req, res: Response, next) => {
  if (SKIP.some((skip) => skip.test(req.originalUrl))) return next();
  const seen = watchRoute(req);
  let rows: number | null = null;
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    rows = rowsOf(body);
    return json(body);
  };
  res.on('finish', () => {
    const signed = req as Signed;
    const guest = signed.portal ?? null;
    if (!signed.user && !guest) return;
    recordAccess({
      at: new Date(),
      tenantId: signed.tenantId ?? signed.user?.tenantId ?? guest?.tenantId ?? null,
      userId: signed.user?.id ?? null,
      tokenId: signed.apiToken?.id ?? null,
      guestId: guest?.guestId ?? null,
      method: req.method,
      route: patternOf(seen, req.originalUrl),
      params: idsOf(seen.params),
      status: res.statusCode,
      rows,
      ip: getClientIp(req) || null,
      device: device(req.headers['user-agent'])
    });
  });
  next();
};
