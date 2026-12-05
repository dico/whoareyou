// v2's routes for groups: the list and a group's page. Thin: read the request, call the
// domain, answer. Mounted in app.js before v1's company routes, under authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { groupDirectory, groupPage } from '../../domain/groups/queries.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';

/** GET /api/companies/directory */
export const groupDirectoryRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await groupDirectory(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/companies/:uuid/page */
export const groupPageRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    res.json(await groupPage(ctxFromRequest(req), req.params.uuid));
  } catch (err) {
    next(err);
  }
};
