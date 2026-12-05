// v2's routes for people. Thin: read the request, call the domain, answer.
// Mounted in app.js before v1's contact routes, under authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { requireMember } from '../../domain/contacts/access.ts';
import { contactDetail } from '../../domain/contacts/detail.ts';
import { contactProfile } from '../../domain/contacts/profile.ts';
import { directory } from '../../domain/contacts/queries.ts';
import { recordView } from '../../domain/contacts/service.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';

/** GET /api/contacts/directory */
export const contactDirectoryRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await directory(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/contacts/:uuid (v1's person page). */
export const contactDetailRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    const ctx = requireMember(ctxFromRequest(req));
    const { id, body } = await contactDetail(ctx, req.params.uuid);
    recordView(ctx, id);
    res.json(body);
  } catch (err) {
    next(err);
  }
};

/** GET /api/contacts/:uuid/profile (v2's person page). */
export const contactProfileRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    const ctx = requireMember(ctxFromRequest(req));
    const { id, body } = await contactProfile(ctx, req.params.uuid);
    recordView(ctx, id);
    res.json(body);
  } catch (err) {
    next(err);
  }
};
