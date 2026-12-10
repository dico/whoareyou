// What signed-in people do, for Systemadministrasjon → Logg (domain/auth/audit-log.ts):
// every write (POST, PUT, PATCH, DELETE) by a person, and every request that was refused
// (403), written to audit_log with the address and the device.
//
// - `activity.write`: { method, path, status }. The path is its shape (/api/contacts/:id),
//   never a body, so nothing anyone wrote ends up here.
// - `request.denied`: a 403, also for a read: someone asking for what is not theirs.
// - API tokens are logged by middleware/auth.js already (api_token.read/write/denied), and
//   sign-in, sessions and the system's settings by their routes.
// - Writes left out: /api/auth and /api/system (logged there), marking notifications read,
//   push devices, and reads that POST a list: routine, and they would drown the rest.
import type { Request, RequestHandler } from 'express';
import { logAuditFromReq } from '../utils/audit.js';
import { pathShape } from './rate-watch.ts';

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const QUIET = [
  /^\/api\/auth(?:[/?]|$)/,
  // System administration logs its own (routes/system.js: system.*).
  /^\/api\/system(?:[/?]|$)/,
  /^\/api\/notifications\/mark-read(?:[/?]|$)/,
  /^\/api\/notifications\/push(?:[/?]|$)/,
  // Reads that POST a list (http/routes/profile-links.ts, reports).
  /^\/api\/contacts\/by-links(?:[/?]|$)/,
  /^\/api\/reports(?:[/?]|$)/
];

type Signed = Request & {
  user?: { id: number; tenantId?: number };
  tenantId?: number;
  apiToken?: unknown;
};

/** What to write for a finished request, or null. Exported for the tests. */
export function activityOf(
  method: string,
  originalUrl: string,
  status: number
): { action: 'activity.write' | 'request.denied'; details: Record<string, unknown> } | null {
  const path = pathShape(originalUrl);
  if (status === 403) return { action: 'request.denied', details: { method, path } };
  if (!WRITES.has(method) || QUIET.some((quiet) => quiet.test(originalUrl))) return null;
  return { action: 'activity.write', details: { method, path, status } };
}

export const activityLog: RequestHandler = (req, res, next) => {
  res.on('finish', () => {
    const signed = req as Signed;
    if (!signed.user || signed.apiToken) return;
    const entry = activityOf(req.method, req.originalUrl, res.statusCode);
    if (!entry) return;
    void logAuditFromReq(req, {
      ...entry,
      userId: signed.user.id,
      tenantId: signed.tenantId ?? signed.user.tenantId ?? null
    });
  });
  next();
};
