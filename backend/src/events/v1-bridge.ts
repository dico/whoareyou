// Until an area has a service that emits its own events, this turns every
// successful write through a v1 route into a coarse `v1.changed` event for
// that area, so v2 screens update when something changes in v1, on another
// device or through an API token. Goes away with v1.
//
// The area is the first path segment after /api: POST /api/contacts/:uuid/fields
// → "contacts". Requests without a tenant (login, portal, public links) and
// failed requests send nothing, and neither do requests where a service has
// already sent its own events.
import type { RequestHandler } from 'express';
import { ctxFromRequest } from '../platform/ctx.ts';
import { hasEmitted } from '../platform/tx.ts';
import { eventFor, publish } from './bus.ts';

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Areas whose writes are about sessions or guests, not the family's data, and reports,
 * which POST only to read (the contact overview would otherwise refresh itself forever).
 */
const SKIP = new Set(['auth', 'portal', 'public', 'events', 'system', 'export', 'reports']);

/**
 * POSTs that only read (a list of addresses in the body): an event from them made every open
 * screen ask again, which POSTed again. «Hent fra profil» did that ~150 times a second on
 * 9 Dec 2026, until the rate limit locked the household out of prod.
 */
const READS = [/^\/api\/contacts\/by-links(?:[/?]|$)/];

export function areaOf(originalUrl: string): string | null {
  if (READS.some((read) => read.test(originalUrl))) return null;
  const match = /^\/api\/([a-z][a-z0-9-]*)/.exec(originalUrl);
  const area = match?.[1];
  return area && !SKIP.has(area) ? area : null;
}

export const v1Bridge: RequestHandler = (req, res, next) => {
  if (WRITES.has(req.method)) {
    res.on('finish', () => {
      if (res.statusCode >= 400 || !req.user || !req.tenantId) return;
      const area = areaOf(req.originalUrl);
      if (!area) return;
      const ctx = ctxFromRequest(req);
      if (hasEmitted(ctx)) return;
      void publish(eventFor(ctx, 'v1.changed', { area }));
    });
  }
  next();
};
