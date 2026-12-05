// v2's routes for people. Thin: read the request, call the domain, answer.
// Mounted in app.js before v1's contact routes, under authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { directory } from '../../domain/contacts/queries.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';

/** GET /api/contacts/directory */
export const contactDirectoryRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await directory(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};
