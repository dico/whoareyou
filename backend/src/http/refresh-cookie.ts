// The refresh token lives in an httpOnly cookie, never in a JSON body or in the page's
// storage (docs/security-auth.md, «Session cookie»). Script on the page cannot read it, and the
// browser sends it only to /api/auth (Path), only from this site (SameSite=Strict), and over
// https only when the page was loaded over https (Secure).
//
// The routes that read the cookie (refresh, logout) also ask for a header a form or a link
// cannot send, and refuse a request whose Origin is another site's.
//
// A second cookie, way_media, lets the browser fetch the household's files under /uploads
// (an <img> or <video> cannot send a header): a token that only /uploads accepts
// (`purpose: 'media'`, middleware/auth.js authenticateMedia), sent only to /uploads, set and
// cleared with the refresh cookie. Before, the access token went in the address (?token=),
// and with it into proxy logs, HTTP cache keys and the browser's history.
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { ForbiddenError } from '../platform/errors.ts';

export const REFRESH_COOKIE = 'way_refresh';
const PATH = '/api/auth';
export const MEDIA_COOKIE = 'way_media';
const MEDIA_PATH = '/uploads';
/**
 * How long a media token lasts. Every refresh gives a new one, but a tab can sit without
 * calling the API for a while and still load pictures; the session is checked on every file.
 */
export const MEDIA_TOKEN_MS = 12 * 60 * 60_000;

/** The header v2 sends with refresh and logout (any value). */
export const CSRF_HEADER = 'x-requested-with';

/** The refresh cookie's value, or null. */
export function readRefreshCookie(req: Request): string | null {
  return readCookie(req, REFRESH_COOKIE);
}

/** The media cookie's value, or null. */
export function readMediaCookie(req: Request): string | null {
  return readCookie(req, MEDIA_COOKIE);
}

/** A cookie's value, or null. Express has no cookie parser here, and two cookies need none. */
function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0 || part.slice(0, at).trim() !== name) continue;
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
 * Whether the cookies get Secure. Always in production, which is served over https (the
 * external TLS proxy); an Origin header claiming http does not turn it off there. Elsewhere,
 * whether the browser loaded the page over https: the Origin header says what the browser
 * sees (behind the proxies node sees plain http), and without one (scripts, tests) req.secure.
 */
export function overHttps(req: Request): boolean {
  if (config.env === 'production') return true;
  const origin = req.headers.origin;
  if (origin && origin !== 'null') return origin.startsWith('https:');
  return req.secure;
}

function options(req: Request, path = PATH) {
  return { httpOnly: true, secure: overHttps(req), sameSite: 'strict' as const, path };
}

/** Sets the refresh cookie for a session that ends at `expiresAt`. */
export function setRefreshCookie(req: Request, res: Response, token: string, expiresAt: Date | string): void {
  const maxAge = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  res.cookie(REFRESH_COOKIE, token, { ...options(req), maxAge });
}

/** Clears both cookies (the refresh cookie and the media cookie). */
export function clearRefreshCookie(req: Request, res: Response): void {
  res.clearCookie(REFRESH_COOKIE, options(req));
  res.clearCookie(MEDIA_COOKIE, options(req, MEDIA_PATH));
}

/** Whose files the media cookie opens: the user and their session (its uuid). */
export type MediaSession = { userId: number; sid: string };

/** A new media cookie: with every access token (sign-in and refresh). */
export function setMediaCookie(req: Request, res: Response, { userId, sid }: MediaSession): void {
  const token = jwt.sign({ userId, sid, purpose: 'media' }, config.jwt.secret, {
    expiresIn: Math.floor(MEDIA_TOKEN_MS / 1000),
  });
  res.cookie(MEDIA_COOKIE, token, { ...options(req, MEDIA_PATH), maxAge: MEDIA_TOKEN_MS });
}

// ── The family portal's cookies (docs/security-public.md, «Family portal») ──
// The same rules as the app's two, under other names and paths: a guest's refresh token is
// sent only to /api/portal/auth, and its media token opens /uploads for the guest's people
// only (`purpose: 'portal-media'`, middleware/portal-auth.js portalAuthenticateMedia).

export const PORTAL_COOKIE = 'way_portal';
const PORTAL_PATH = '/api/portal/auth';
export const PORTAL_MEDIA_COOKIE = 'way_portal_media';

/** The portal's refresh cookie, or null. */
export function readPortalCookie(req: Request): string | null {
  return readCookie(req, PORTAL_COOKIE);
}

/** The portal's media cookie, or null. */
export function readPortalMediaCookie(req: Request): string | null {
  return readCookie(req, PORTAL_MEDIA_COOKIE);
}

/** A guest's session: its refresh token until `expiresAt`, and a media token for the guest. */
export function setPortalCookies(
  req: Request,
  res: Response,
  s: { refreshToken?: string; expiresAt?: Date | string; guestId: number; sid: string }
): void {
  if (s.refreshToken && s.expiresAt) {
    const maxAge = Math.max(0, new Date(s.expiresAt).getTime() - Date.now());
    res.cookie(PORTAL_COOKIE, s.refreshToken, { ...options(req, PORTAL_PATH), maxAge });
  }
  const media = jwt.sign({ portalGuestId: s.guestId, sid: s.sid, purpose: 'portal-media' }, config.jwt.secret, {
    expiresIn: Math.floor(MEDIA_TOKEN_MS / 1000),
  });
  res.cookie(PORTAL_MEDIA_COOKIE, media, { ...options(req, MEDIA_PATH), maxAge: MEDIA_TOKEN_MS });
}

/** Clears both of the portal's cookies. */
export function clearPortalCookies(req: Request, res: Response): void {
  res.clearCookie(PORTAL_COOKIE, options(req, PORTAL_PATH));
  res.clearCookie(PORTAL_MEDIA_COOKIE, options(req, MEDIA_PATH));
}

const parse = (value: string) => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

/**
 * A request from another site is refused. No Origin (a script, an old browser on a GET) is
 * let through: the cookie is SameSite=Strict and the header is required where it counts.
 * Allowed: an origin listed in CORS_ORIGIN (scheme, host and port), and the site the request
 * was sent to: the same scheme (https in production, behind the TLS proxy; elsewhere the
 * request's own) and host name. The port is compared only when the Host header has one:
 * nginx's $host leaves it out. So http://<host> is refused in production, where the app is
 * https only. In dev CORS_ORIGIN is '*', and any origin is let through, as CORS does there.
 */
export function originAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (config.cors.origin === '*') return true;
  const from = parse(origin);
  if (!from) return false;
  const listed = config.cors.origin
    .split(',')
    .map((o: string) => parse(o.trim())?.origin)
    .filter(Boolean);
  if (listed.includes(from.origin)) return true;
  const host = req.headers.host;
  const to = host ? parse(`http://${host}`) : null;
  if (!to) return false;
  const scheme = config.env === 'production' ? 'https:' : `${req.protocol}:`;
  return from.protocol === scheme && from.hostname === to.hostname && (!to.port || from.port === to.port);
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
