// v2's routes for the timeline, memories and «Snart». Thin: read the request,
// call the domain, answer. Mounted in app.js before v1's post routes, under
// authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { MemoryDayQuery, TimelineQuery, UpcomingQuery } from '../../contracts.ts';
import { upcoming } from '../../domain/calendar/upcoming.ts';
import { memoryDay, photoMap, postView, timeline } from '../../domain/posts/queries.ts';
import { hideMemory } from '../../domain/posts/service.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { parse } from '../parse.ts';

/** GET /api/posts/timeline */
export const timelineRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await timeline(ctxFromRequest(req), parse(TimelineQuery, req.query)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/posts/memories/day */
export const memoryDayRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await memoryDay(ctxFromRequest(req), parse(MemoryDayQuery, req.query)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/posts/map: the map's photo layer */
export const photoMapRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await photoMap(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/posts/:uuid/view */
export const postViewRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    res.json(await postView(ctxFromRequest(req), req.params.uuid));
  } catch (err) {
    next(err);
  }
};

/** POST (hide) and DELETE (show again) /api/posts/:uuid/hide-memory */
export const hideMemoryRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    await hideMemory(ctxFromRequest(req), req.params.uuid, req.method === 'POST');
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

/** GET /api/calendar/upcoming */
export const upcomingRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await upcoming(ctxFromRequest(req), parse(UpcomingQuery, req.query)));
  } catch (err) {
    next(err);
  }
};
