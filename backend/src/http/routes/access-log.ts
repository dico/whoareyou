// The access log for admins (S-10, domain/auth/access-log.ts). Thin: read the request, call the
// domain, answer. Mounted in app.js under authenticate + tenantScope; the domain checks the role
// (system admin for /api/system, the household's admin for /api/auth/tenant).
import type { RequestHandler } from 'express';
import { AccessLogQuery } from '../../contracts.ts';
import {
  accessLogActors,
  accessLogExport,
  accessLogHousehold,
  type AccessLogScope
} from '../../domain/auth/access-log.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { parse } from '../parse.ts';

/** GET /api/system/access-log/actors, GET /api/auth/tenant/access-log/actors */
export const accessLogActorsRoute =
  (scope: AccessLogScope): RequestHandler =>
  async (req, res, next) => {
    try {
      res.json(await accessLogActors(ctxFromRequest(req), scope));
    } catch (err) {
      next(err);
    }
  };

/** GET /api/system/access-log?kind=&id=&from=&to=, GET /api/auth/tenant/access-log?… */
export const accessLogRoute =
  (scope: AccessLogScope): RequestHandler =>
  async (req, res, next) => {
    try {
      // The role before the query: someone else gets 403, not a 400 about the query
      const ctx = ctxFromRequest(req);
      await accessLogHousehold(ctx, scope);
      res.json(await accessLogExport(ctx, scope, parse(AccessLogQuery, req.query)));
    } catch (err) {
      next(err);
    }
  };
