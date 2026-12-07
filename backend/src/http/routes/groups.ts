// v2's routes for groups: the list, a group's page and the group's own dates. Thin: read
// the request, call the domain, answer. Mounted in app.js before v1's company routes, under
// authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { GroupDateInput, GroupDatePatch } from '../../contracts.ts';
import { groupDirectory, groupPage } from '../../domain/groups/queries.ts';
import { addDate, removeDate, updateDate } from '../../domain/groups/service.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { parse } from '../parse.ts';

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

/** POST /api/companies/:uuid/dates: answers 201 with the new date's id. */
export const addGroupDateRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    const id = await addDate(ctxFromRequest(req), req.params.uuid, parse(GroupDateInput, req.body));
    res.status(201).json({ id });
  } catch (err) {
    next(err);
  }
};

/** PUT /api/companies/dates/:dateId */
export const updateGroupDateRoute: RequestHandler<{ dateId: string }> = async (req, res, next) => {
  try {
    await updateDate(ctxFromRequest(req), Number(req.params.dateId), parse(GroupDatePatch, req.body));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/companies/dates/:dateId */
export const deleteGroupDateRoute: RequestHandler<{ dateId: string }> = async (req, res, next) => {
  try {
    await removeDate(ctxFromRequest(req), Number(req.params.dateId));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};
