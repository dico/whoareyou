// v2's routes for the timeline, memories and «Snart». Thin: read the request,
// call the domain, answer. Mounted in app.js before v1's post routes, under
// authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { MemoryDayQuery, PostMergeInput, TimelineQuery, UpcomingQuery } from '../../contracts.ts';
import { upcoming } from '../../domain/calendar/upcoming.ts';
import { listPostDuplicates, mergePostDuplicates, postDuplicateGroup } from '../../domain/posts/duplicates.ts';
import { memoryDay, photoMap, postGroupMembers, postView, timeline } from '../../domain/posts/queries.ts';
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

/** GET /api/posts/:uuid/groups/:groupUuid/members: «Medlemmer på den tiden» */
export const postGroupMembersRoute: RequestHandler<{ uuid: string; groupUuid: string }> = async (req, res, next) => {
  try {
    res.json(await postGroupMembers(ctxFromRequest(req), req.params.uuid, req.params.groupUuid));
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

/** GET /api/posts/duplicates: the same moment stored more than once (Opprydding) */
export const postDuplicatesRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await listPostDuplicates(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/posts/duplicates/:uuid: the group the post is in, the copies side by side */
export const postDuplicateGroupRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    res.json(await postDuplicateGroup(ctxFromRequest(req), req.params.uuid));
  } catch (err) {
    next(err);
  }
};

/** POST /api/posts/duplicates/merge */
export const mergePostDuplicatesRoute: RequestHandler = async (req, res, next) => {
  try {
    const { uuids } = parse(PostMergeInput, req.body);
    res.json(await mergePostDuplicates(ctxFromRequest(req), uuids));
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
