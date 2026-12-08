// The refresh token lives in an httpOnly cookie, never in a JSON body or in the page's
// storage (docs/security.md, «Session cookie»). Script on the page cannot read it, and the
// browser sends it only to /api/auth (Path), only from this site (SameSite=Strict), and over
// https only when the page was loaded over https (Secure).
//
// The routes that read the cookie (refresh, logout) also ask for a header a form or a link
// cannot send, and refuse a request whose Origin is another site's.
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { config } from '../config/index.js';
import { ForbiddenError } from '../platform/errors.ts';

export const REFRESH_COOKIE = 'way_refresh';
const PATH = '/api/auth';

/** The header v2 sends with refresh and logout (any value). */
export const CSRF_HEADER = 'x-requested-with';

/** The cookie's value, or null. Express has no cookie parser here, and one cookie needs none. */
export function readRefreshCookie(req: Request): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0 || part.slice(0, at).trim() !== REFRESH_COOKIE) continue;
    const value = part.slice(at + 1).trim();
    try {
      return decodeURIComponent(value) || null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Whether the browser loaded the page over https. The Origin header says what the browser
 * sees; behind the proxies (external TLS proxy → nginx in the container → node) the protocol
 * node sees is http, so req.secure alone would leave Secure off in prod. Without an Origin
 * (scripts, tests) it is req.secure, or production.
 */
export function overHttps(req: Request): boolean {
  const origin = req.headers.origin;
  if (origin && origin !== 'null') return origin.startsWith('https:');
  return req.secure || config.env === 'production';
}

function options(req: Request) {
  return { httpOnly: true, secure: overHttps(req), sameSite: 'strict' as const, path: PATH };
}

/** Sets the cookie for a session that ends at `expiresAt`. */
export function setRefreshCookie(req: Request, res: Response, token: string, expiresAt: Date | string): void {
  const maxAge = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  res.cookie(REFRESH_COOKIE, token, { ...options(req), maxAge });
}

export function clearRefreshCookie(req: Request, res: Response): void {
  res.clearCookie(REFRESH_COOKIE, options(req));
}

const hostOf = (value: string) => {
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname.toLowerCase();
  } catch {
    return null;
  }
};

/**
 * A request from another site is refused. No Origin (a script, an old browser on a GET) is
 * let through: the cookie is SameSite=Strict and the header is required where it counts.
 * Allowed: the origins in CORS_ORIGIN, and the site the request was sent to (the host name,
 * without the port, which nginx's $host leaves out). In dev CORS_ORIGIN is '*', and any
 * origin is let through, as CORS does there.
 */
export function originAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (config.cors.origin === '*') return true;
  const listed = config.cors.origin.split(',').map((o: string) => o.trim().replace(/\/$/, ''));
  if (listed.includes(origin)) return true;
  const host = req.headers.host;
  return Boolean(host) && hostOf(origin) === hostOf(host ?? '');
}

/** For the routes that sign in (they set the cookie): same site only. */
export const sameSite: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  if (!originAllowed(req)) return next(new ForbiddenError('Cross-site request refused'));
  next();
};

/** For the routes that act on the cookie alone (refresh, logout): same site, and the header. */
export const cookieRequest: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  if (!originAllowed(req)) return next(new ForbiddenError('Cross-site request refused'));
  if (!req.headers[CSRF_HEADER]) return next(new ForbiddenError('Missing X-Requested-With header'));
  next();
};
