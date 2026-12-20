import { Router } from 'express';
import { parse } from '../http/parse.ts';
import { originAllowed } from '../http/refresh-cookie.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { ForbiddenError } from '../platform/errors.ts';
import {
  PortalAdminGuestContacts,
  PortalAdminGuestInput,
  PortalAdminGuestPatch,
  PortalAdminLinkInput,
} from '../contracts.ts';
import { portalGuests, portalLinks, portalSessions, portalSettings } from '../domain/portal/queries.ts';
import {
  createGuest,
  createLink,
  deleteGuest,
  endSession,
  revokeLink,
  setGuestPeople,
  updateGuest,
} from '../domain/portal/service.ts';

// The family portal for the household's admins (docs/portal.md «Admin»). Thin: parse with the
// contract, call domain/portal, answer. The services check the role again.
const router = Router();

// Admins of the household only (docs/security-access.md: the family portal is not in the
// permission list).
router.use((req, res, next) => {
  if (req.user.role !== 'admin') return next(new ForbiddenError('Admin access required'));
  next();
});

const wrap = (handler) => async (req, res, next) => {
  try {
    await handler(ctxFromRequest(req), req, res);
  } catch (err) { next(err); }
};

// GET /api/portal-admin/settings — the household's switch, and whether the portal is on at all
router.get('/settings', wrap(async (ctx, req, res) => {
  res.json(await portalSettings(ctx));
}));

// ── Guests ──

router.get('/guests', wrap(async (ctx, req, res) => {
  res.json(await portalGuests(ctx));
}));

router.post('/guests', wrap(async (ctx, req, res) => {
  const uuid = await createGuest(ctx, parse(PortalAdminGuestInput, req.body));
  res.status(201).json({ uuid });
}));

router.put('/guests/:uuid', wrap(async (ctx, req, res) => {
  await updateGuest(ctx, req.params.uuid, parse(PortalAdminGuestPatch, req.body));
  res.json({ message: 'Guest updated' });
}));

router.delete('/guests/:uuid', wrap(async (ctx, req, res) => {
  await deleteGuest(ctx, req.params.uuid);
  res.json({ message: 'Guest deleted' });
}));

router.put('/guests/:uuid/contacts', wrap(async (ctx, req, res) => {
  await setGuestPeople(ctx, req.params.uuid, parse(PortalAdminGuestContacts, req.body));
  res.json({ message: 'Contacts updated' });
}));

// ── Share links ──

router.get('/links', wrap(async (ctx, req, res) => {
  res.json(await portalLinks(ctx));
}));

// The answer's url holds the token after `#`, shown this once (docs/security.md principle 4)
router.post('/links', wrap(async (ctx, req, res) => {
  // The link points at the page the admin is on, when that is this site (dev has no CORS_ORIGIN).
  const origin = req.headers.origin && originAllowed(req) ? req.headers.origin : undefined;
  res.status(201).json(await createLink(ctx, parse(PortalAdminLinkInput, req.body), origin));
}));

router.delete('/links/:uuid', wrap(async (ctx, req, res) => {
  await revokeLink(ctx, req.params.uuid);
  res.json({ message: 'Link revoked' });
}));

// ── Devices ──

router.get('/sessions', wrap(async (ctx, req, res) => {
  res.json(await portalSessions(ctx));
}));

router.delete('/sessions/:uuid', wrap(async (ctx, req, res) => {
  await endSession(ctx, req.params.uuid);
  res.json({ message: 'Session revoked' });
}));

export default router;
