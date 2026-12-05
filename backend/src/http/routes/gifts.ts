// v2's gift routes: the plan for an occasion and a person's history. Thin:
// read the request, call the domain, answer. Mounted in app.js before v1's
// gift routes, under authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { giftHistory, giftPlanning } from '../../domain/gifts/planning.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';

/** GET /api/gifts/planning?event=<uuid> */
export const giftPlanningRoute: RequestHandler = async (req, res, next) => {
  try {
    const event = typeof req.query.event === 'string' && req.query.event ? req.query.event : undefined;
    res.json(await giftPlanning(ctxFromRequest(req), event));
  } catch (err) {
    next(err);
  }
};

/** GET /api/gifts/history/:contactUuid */
export const giftHistoryRoute: RequestHandler<{ contactUuid: string }> = async (req, res, next) => {
  try {
    res.json(await giftHistory(ctxFromRequest(req), req.params.contactUuid));
  } catch (err) {
    next(err);
  }
};
