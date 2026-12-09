// v2's routes for groups: the list, a group's page and the group's own dates. Thin: read
// the request, call the domain, answer. Mounted in app.js before v1's company routes, under
// authenticate + tenantScope.
import type { RequestHandler } from 'express';
import {
  BrregSearchQuery,
  GroupDateInput,
  GroupDatePatch,
  GroupDuplicateDismissal,
  MergeInput
} from '../../contracts.ts';
import { lookUpBrregUnit, searchBrreg } from '../../domain/groups/brreg.ts';
import { requireMember } from '../../domain/contacts/access.ts';
import {
  dismissGroupDuplicate,
  dismissedGroupDuplicates,
  findGroupDuplicates,
  restoreGroupDuplicate
} from '../../domain/groups/duplicates.ts';
import { groupMergePreview, mergeGroups } from '../../domain/groups/merge.ts';
import { groupDirectory, groupMemberHistory, groupPage } from '../../domain/groups/queries.ts';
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

/** GET /api/companies/:uuid/member-history: who is or was in it, for «Merk medlemmer». */
export const groupMemberHistoryRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    res.json(await groupMemberHistory(ctxFromRequest(req), req.params.uuid));
  } catch (err) {
    next(err);
  }
};

// Opprydding → Like grupper (domain/groups/duplicates.ts and merge.ts): clean-up permission.

/** GET /api/companies/tools/duplicates */
export const groupDuplicatesRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await findGroupDuplicates(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/companies/tools/dismissed-duplicates */
export const dismissedGroupDuplicatesRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await dismissedGroupDuplicates(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** POST /api/companies/tools/dismiss-duplicate and restore-duplicate */
export const setGroupDuplicateAsideRoute =
  (restore: boolean): RequestHandler =>
  async (req, res, next) => {
    try {
      const input = parse(GroupDuplicateDismissal, req.body);
      const ctx = ctxFromRequest(req);
      res.json(await (restore ? restoreGroupDuplicate(ctx, input) : dismissGroupDuplicate(ctx, input)));
    } catch (err) {
      next(err);
    }
  };

/** GET /api/companies/tools/merge-preview?keep_uuid=&merge_uuid= */
export const groupMergePreviewRoute: RequestHandler = async (req, res, next) => {
  try {
    const input = parse(MergeInput, req.query);
    res.json(await groupMergePreview(ctxFromRequest(req), input.keep_uuid, input.merge_uuid));
  } catch (err) {
    next(err);
  }
};

/** POST /api/companies/tools/merge: merge_uuid becomes part of keep_uuid and is deleted. */
export const mergeGroupsRoute: RequestHandler = async (req, res, next) => {
  try {
    const input = parse(MergeInput, req.body);
    res.json(await mergeGroups(ctxFromRequest(req), input.keep_uuid, input.merge_uuid));
  } catch (err) {
    next(err);
  }
};

// «Hent fra Brønnøysund» (domain/groups/brreg.ts): members only; nothing of theirs is sent.

/** GET /api/companies/brreg/search?q=<name> */
export const brregSearchRoute: RequestHandler = async (req, res, next) => {
  try {
    requireMember(ctxFromRequest(req));
    const { q } = parse(BrregSearchQuery, req.query);
    res.json({ units: await searchBrreg(q) });
  } catch (err) {
    next(err);
  }
};

/** GET /api/companies/brreg/units/:orgNumber */
export const brregUnitRoute: RequestHandler<{ orgNumber: string }> = async (req, res, next) => {
  try {
    requireMember(ctxFromRequest(req));
    res.json(await lookUpBrregUnit(req.params.orgNumber));
  } catch (err) {
    next(err);
  }
};
