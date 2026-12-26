// Who the rate limits stop, and what they were asking for (app.js's limiters).
//
// - The general API limit counts per login, not per address: a whole household shares one
//   address at home, and one device stuck in a loop must not lock everyone else out
//   (9 Dec 2026, when prod refused the family for half an hour). Only a session's own access
//   token, checked with the secret, counts as a login, so a made-up token is just an address.
// - Each refusal is counted. The first in a while is written to the log at once, then a line
//   a minute while it goes on, with how many and the paths asked for most, so the log says
//   what the loop or the attack was (Pulse's log view).
// - limitStatus() is what GET /api/health/limits answers: whether anyone was refused in the
//   last two minutes, per limiter, without addresses or logins. Pulse's monitor on it goes
//   down when someone is (a device in a loop, or someone guessing passwords).
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { addressKey } from './client-ip.ts';

/** Refusals this long ago or older are over. */
export const QUIET_MS = 2 * 60_000;
/** While refusals go on, a log line this often. */
export const LOG_EVERY_MS = 60_000;
const MAX_PATHS = 40;
const MAX_CLIENTS = 1_000;

type Refused = {
  limiter: string;
  client: string;
  ip: string;
  first: number;
  last: number;
  /** Since the last log line. */
  count: number;
  total: number;
  loggedAt: number;
  paths: Map<string, number>;
};

const refused = new Map<string, Refused>();

type Log = (line: string) => void;
let log: Log = (line) => console.warn(line);

/** For the tests: where the lines go, and a clean slate. */
export function setRateLog(next: Log): void {
  log = next;
}
export function resetRateWatch(): void {
  refused.clear();
}

/**
 * The key the general limit counts by: `user:<id>` for a valid access token of a session,
 * otherwise `ip:<address>`. API tokens (`way_…`) and anything that does not verify count by
 * address.
 */
export function limitKey(secret: string) {
  return (req: Request): string => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      try {
        const payload = jwt.verify(header.slice(7), secret) as jwt.JwtPayload;
        if (payload && !payload.purpose && !payload.type && payload.sid && payload.userId) {
          return `user:${String(payload.userId)}`;
        }
      } catch {
        // Expired or not ours: counted by address
      }
    }
    return `ip:${addressKey(req.ip)}`;
  };
}

/** «/api/contacts/3f2a…/photos/12» → «/api/contacts/:id/photos/:id», so one loop is one line. */
export function pathShape(path: string): string {
  return path
    .split('?')[0]!
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}(?=\/|$)/gi, '/:id')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .replace(/\/[A-Za-z0-9_-]{20,}(?=\/|$)/g, '/:id')
    .slice(0, 120);
}

function line(r: Refused, now: number): string {
  const top = [...r.paths.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([p, n]) => `${p} ×${n}`)
    .join(', ');
  const seconds = Math.max(1, Math.round((now - (r.loggedAt || r.first)) / 1000));
  return (
    `[rate-limit] ${r.limiter}: refused ${r.client}` +
    (r.client === `ip:${r.ip}` ? '' : ` (from ${r.ip})`) +
    ` ${r.count} times in ${seconds}s (${r.total} since ${new Date(r.first).toISOString()})` +
    (top ? `; most: ${top}` : '')
  );
}

type RefusalStart = (limiter: string, ip: string) => void;
const starts = new Set<RefusalStart>();

/**
 * Hears when a limiter starts refusing someone (the first refusal after a quiet while): the
 * security alerts (events/subscribers/security-alerts.ts). Returns the unsubscribe.
 */
export function onRefusalStart(listener: RefusalStart): () => void {
  starts.add(listener);
  return () => starts.delete(listener);
}

/** Counts a refusal (and logs it when it is time). */
export function noteRefused(
  limiter: string,
  client: string,
  ip: string,
  method: string,
  path: string,
  now = Date.now()
): void {
  const key = `${limiter}|${client}`;
  let r = refused.get(key);
  if (r && now - r.last > QUIET_MS) {
    refused.delete(key);
    r = undefined;
  }
  if (!r) {
    if (refused.size >= MAX_CLIENTS) prune(now);
    r = { limiter, client, ip, first: now, last: now, count: 0, total: 0, loggedAt: 0, paths: new Map() };
    refused.set(key, r);
    for (const listener of starts) {
      try {
        listener(limiter, ip);
      } catch (err) {
        console.error('[rate-limit] listener failed:', err);
      }
    }
  }
  r.last = now;
  r.ip = ip;
  r.count++;
  r.total++;
  const shape = `${method} ${pathShape(path)}`;
  if (r.paths.has(shape) || r.paths.size < MAX_PATHS) r.paths.set(shape, (r.paths.get(shape) ?? 0) + 1);
  if (!r.loggedAt || now - r.loggedAt >= LOG_EVERY_MS) {
    log(line(r, now));
    r.loggedAt = now;
    r.count = 0;
    r.paths.clear();
  }
}

function prune(now: number): void {
  for (const [key, r] of refused) if (now - r.last > QUIET_MS) refused.delete(key);
}

/** express-rate-limit's `handler`: count it, then answer as the limiter would. */
export function refusedHandler(limiter: string, key: (req: Request) => string) {
  return (req: Request, res: Response, _next: NextFunction, options: { statusCode: number; message: unknown }) => {
    noteRefused(limiter, key(req), req.ip ?? 'unknown', req.method, req.originalUrl ?? req.url);
    res.status(options.statusCode).json(options.message);
  };
}

export type LimitStatus = {
  ok: boolean;
  /** Per limiter: how many logins or addresses were refused in the last two minutes. */
  limited: { limiter: string; clients: number; refused: number; since: string }[];
};

/** Whether anyone is refused now (the last two minutes), without saying who. */
export function limitStatus(now = Date.now()): LimitStatus {
  prune(now);
  const per = new Map<string, { clients: number; refused: number; since: number }>();
  for (const r of refused.values()) {
    const p = per.get(r.limiter) ?? { clients: 0, refused: 0, since: r.first };
    p.clients++;
    p.refused += r.total;
    p.since = Math.min(p.since, r.first);
    per.set(r.limiter, p);
  }
  const limited = [...per.entries()].map(([limiter, p]) => ({
    limiter,
    clients: p.clients,
    refused: p.refused,
    since: new Date(p.since).toISOString()
  }));
  return { ok: limited.length === 0, limited };
}
