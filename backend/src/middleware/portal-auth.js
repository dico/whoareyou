import jwt from 'jsonwebtoken';
import { db } from '../db.js';
import { config } from '../config/index.js';
import { AppError } from '../utils/errors.js';
import { getSetting } from '../utils/settings.js';
import { readPortalMediaCookie } from '../http/refresh-cookie.ts';

/**
 * Portal authentication middleware.
 * Validates portal JWT tokens (type: 'portal') and loads contactIds.
 * Completely separate from the main authenticate middleware.
 * Sets req.portal = { guestId, tenantId, contactIds, displayName, sessionId }
 */
export async function portalAuthenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('Portal authentication required', 401);
    }

    let payload;
    try {
      payload = jwt.verify(authHeader.slice(7), config.jwt.secret);
    } catch {
      throw new AppError('Invalid or expired portal token', 401);
    }

    // CRITICAL: Only accept portal tokens — never main app tokens
    if (payload.type !== 'portal' || !payload.sid) {
      throw new AppError('Invalid token type', 401);
    }

    req.portal = await portalContext(payload.portalGuestId, payload.sid);
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    next(new AppError('Portal authentication failed', 401));
  }
}

/**
 * For files under /uploads: the portal's media cookie (`way_portal_media`, set with every
 * access token, http/refresh-cookie.ts), since an <img> cannot send a header. It holds a token
 * with `purpose: 'portal-media'`, which portalAuthenticate refuses, so it opens files and
 * nothing else; the session and the guest's people are checked on every file.
 */
export async function portalAuthenticateMedia(req, res, next) {
  try {
    const raw = readPortalMediaCookie(req);
    if (!raw) throw new AppError('Portal authentication required', 401);
    let payload;
    try {
      payload = jwt.verify(raw, config.jwt.secret);
    } catch {
      throw new AppError('Invalid or expired portal token', 401);
    }
    if (payload.purpose !== 'portal-media' || payload.type || !payload.sid) {
      throw new AppError('Portal authentication required', 401);
    }
    req.portal = await portalContext(payload.portalGuestId, payload.sid);
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    next(new AppError('Portal authentication failed', 401));
  }
}

/**
 * The guest behind a token: the portal on (in code, for the system, for the household), the
 * guest active, the session live, and the people they may see, always from the database.
 */
async function portalContext(guestId, sid) {
  // The portal can be off in code (config.portal, docs/portal.md); then this also closes
  // the portal's fallback on /uploads (app.js).
  if (!config.portal.enabled) throw new AppError('Not found', 404);

  const globalEnabled = await getSetting('portal_enabled', 'true');
  if (globalEnabled !== 'true') throw new AppError('Portal is disabled', 403);

  const guest = await db('portal_guests').where({ id: guestId, is_active: true }).first();
  if (!guest) throw new AppError('Portal guest not found or inactive', 401);

  const tenant = await db('tenants').where({ id: guest.tenant_id }).first();
  if (!tenant?.portal_enabled) throw new AppError('Portal is disabled for this household', 403);

  // A revoked or expired session stops at once, not when the token runs out.
  const session = await db('portal_sessions')
    .where({ uuid: sid, portal_guest_id: guest.id, is_active: true })
    .where('expires_at', '>', db.fn.now())
    .first();
  if (!session) throw new AppError('Portal session expired', 401);
  await db('portal_sessions').where({ id: session.id }).update({ last_activity_at: db.fn.now() });

  // contactIds: ALWAYS from the database, never from the token
  const contactRows = await db('portal_guest_contacts')
    .where({ portal_guest_id: guest.id })
    .join('contacts', 'portal_guest_contacts.contact_id', 'contacts.id')
    .whereNull('contacts.deleted_at')
    .select('contacts.id');
  const contactIds = contactRows.map((r) => r.id);
  if (!contactIds.length) throw new AppError('No contacts assigned to this portal guest', 403);

  return {
    guestId: guest.id,
    guestUuid: guest.uuid,
    tenantId: guest.tenant_id,
    contactIds,
    displayName: guest.display_name,
    sessionId: sid,
  };
}
