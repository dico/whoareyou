// The family portal's pages that a guest's rights open (docs/portal.md «Rights per guest»):
// who they are and what they may do, the wishlists and their own wishes, and the family tree.
// Thin: read the request, call the domain, answer. Registered in routes/portal.js, behind its
// switch in code, rate limit and portalAuthenticate; the domain checks each right (403).
import type { RequestHandler } from 'express';
import { PortalWishInput, PortalWishPatch } from '../../contracts.ts';
import { addGuestWish, deleteGuestWish, updateGuestWish } from '../../domain/gifts/service.ts';
import { guestWishlists } from '../../domain/gifts/queries.ts';
import { portalMe } from '../../domain/portal/queries.ts';
import { portalTree } from '../../domain/relationships/queries.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { parse } from '../parse.ts';

const wishId = (raw: string): number => {
  if (!/^\d{1,10}$/.test(raw)) throw new NotFoundError('Wish not found');
  return Number(raw);
};

/** GET /api/portal/me */
export const portalMeRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await portalMe(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** GET /api/portal/wishlists (see_wishlists or edit_own_wishes) */
export const portalWishlistsRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await guestWishlists(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** POST /api/portal/wishes (edit_own_wishes) */
export const addPortalWishRoute: RequestHandler = async (req, res, next) => {
  try {
    res.status(201).json(await addGuestWish(ctxFromRequest(req), parse(PortalWishInput, req.body)));
  } catch (err) {
    next(err);
  }
};

/** PUT /api/portal/wishes/:id (edit_own_wishes) */
export const updatePortalWishRoute: RequestHandler<{ id: string }> = async (req, res, next) => {
  try {
    await updateGuestWish(ctxFromRequest(req), wishId(req.params.id), parse(PortalWishPatch, req.body));
    res.json({ message: 'Wish updated' });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/portal/wishes/:id (edit_own_wishes) */
export const deletePortalWishRoute: RequestHandler<{ id: string }> = async (req, res, next) => {
  try {
    await deleteGuestWish(ctxFromRequest(req), wishId(req.params.id));
    res.json({ message: 'Wish deleted' });
  } catch (err) {
    next(err);
  }
};

/** GET /api/portal/tree (see_tree) */
export const portalTreeRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await portalTree(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};
