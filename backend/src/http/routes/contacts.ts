// v2's routes for people and their relationships. Thin: read the request, call the domain, answer.
// Mounted in app.js before v1's contact routes, under authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { ContactReportRequest, ProfileLinksRequest, type ContactSaved } from '../../contracts.ts';
import { requireMember } from '../../domain/contacts/access.ts';
import { contactDetail, type ContactRow } from '../../domain/contacts/detail.ts';
import { contactProfile } from '../../domain/contacts/profile.ts';
import { contactReport } from '../../domain/contacts/report.ts';
import { findByProfileLinks } from '../../domain/contacts/profile-links.ts';
import { directory } from '../../domain/contacts/queries.ts';
import { recordView } from '../../domain/contacts/service.ts';
import { relationshipGraph } from '../../domain/relationships/queries.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { parse } from '../parse.ts';

/** GET /api/contacts/directory */
export const contactDirectoryRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await directory(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/contacts/by-links: who has these LinkedIn or Facebook profiles as a contact field
 * («Hent fra profil»). A read sent as POST: the profile's link and its family's.
 */
export const profileLinksRoute: RequestHandler = async (req, res, next) => {
  try {
    const { urls } = parse(ProfileLinksRequest, req.body);
    res.json(await findByProfileLinks(ctxFromRequest(req), urls));
  } catch (err) {
    next(err);
  }
};

/** POST /api/reports/contacts: the contact overview (v1's /contacts/overview, v2's table). */
export const contactReportRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await contactReport(ctxFromRequest(req), parse(ContactReportRequest, req.body)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/relationships/graph (v2's tree). */
export const relationshipGraphRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await relationshipGraph(ctxFromRequest(req)));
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

/** The person as POST and PUT /api/contacts answer (ContactSaved). */
export function savedContact(c: ContactRow): ContactSaved {
  return {
    uuid: c.uuid,
    first_name: c.first_name,
    last_name: c.last_name,
    nickname: c.nickname,
    birth_day: c.birth_day,
    birth_month: c.birth_month,
    birth_year: c.birth_year,
    how_we_met: c.how_we_met,
    notes: c.notes,
    is_favorite: Boolean(c.is_favorite),
    visibility: c.visibility,
    created_at: c.created_at.toISOString(),
    updated_at: c.updated_at.toISOString()
  };
}
