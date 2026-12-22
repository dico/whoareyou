import { Router } from 'express';
import { db } from '../db.js';
import { ctxFromRequest } from '../platform/ctx.ts';
import { geoDbInfo } from '../platform/geoip.ts';
import { logAuditFromReq } from '../utils/audit.js';
import { getClientIp } from '../utils/ip.js';
import { requireAdmin } from '../domain/auth/household.ts';
import { screenAllows } from '../domain/signage/access.ts';
import {
  createScreen,
  deleteScreen,
  hashToken,
  markScreenSeen,
  newScreenToken,
  updateScreen,
} from '../domain/signage/service.ts';

// Reads here; every write goes through domain/signage/service.ts. Only the household's admins
// manage screens; the feed and its pictures need only the token (and the screen's own
// address or country list, domain/signage/access.ts).
const router = Router();

// A screen is a public link to the household's pictures: making one, turning it off or on,
// changing where it may be shown from, a new token, deleting it and a refused feed go to the
// security log (docs/security.md «Audit log»).
function audit(req, action, details) {
  logAuditFromReq(req, { action, userId: req.user.id, tenantId: req.tenantId, details });
}

function serializeScreen(row, includeToken) {
  const out = {
    uuid: row.uuid,
    name: row.name,
    token: row.token || null,
    is_active: !!row.is_active,
    contact_uuids: parseJson(row.contact_uuids, []),
    visibility_filter: row.visibility_filter,
    days_back: row.days_back,
    display_mode: row.display_mode,
    slide_interval: row.slide_interval,
    show_body: !!row.show_body,
    show_contact_name: !!row.show_contact_name,
    show_reactions: !!row.show_reactions,
    show_comments: !!row.show_comments,
    show_date: !!row.show_date,
    max_posts: row.max_posts,
    shuffle: !!row.shuffle,
    include_sensitive: !!row.include_sensitive,
    feed_layout: row.feed_layout,
    multi_image: row.multi_image,
    image_fit: row.image_fit || 'contain',
    allowed_ips: row.allowed_ips || null,
    allowed_countries: row.allowed_countries || null,
    last_accessed_at: row.last_accessed_at,
    created_at: row.created_at,
  };
  return out;
}

function parseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : fallback;
  } catch { return fallback; }
}

// ── Admin endpoints (require auth, and an admin of the household) ──

// GET /api/signage — list screens for this tenant, with the caller's own address (a hint for
// the address list) and whether the server has its country database (a country list without
// it lets only the local network in).
router.get('/', async (req, res, next) => {
  try {
    await requireAdmin(ctxFromRequest(req));
    const rows = await db('signage_screens')
      .where({ tenant_id: req.tenantId })
      .orderBy('created_at', 'desc');
    res.json({
      screens: rows.map(r => serializeScreen(r)),
      client_ip: getClientIp(req),
      geo_ready: geoDbInfo().ready,
    });
  } catch (err) { next(err); }
});

// POST /api/signage — create new screen
router.post('/', async (req, res, next) => {
  try {
    const id = await createScreen(ctxFromRequest(req), req.body || {});
    const row = await db('signage_screens').where({ id }).first();
    audit(req, 'signage.create', {
      screen_uuid: row.uuid,
      name: row.name,
      allowed_ips: row.allowed_ips || null,
      allowed_countries: row.allowed_countries || null,
    });
    res.status(201).json({ screen: serializeScreen(row) });
  } catch (err) { next(err); }
});

// PATCH /api/signage/:uuid — update screen config
router.patch('/:uuid', async (req, res, next) => {
  try {
    const before = await db('signage_screens')
      .where({ uuid: req.params.uuid, tenant_id: req.tenantId })
      .first('allowed_ips', 'allowed_countries');
    const id = await updateScreen(ctxFromRequest(req), req.params.uuid, req.body || {});
    const fresh = await db('signage_screens').where({ id }).first();
    // Turned off or on, or where it may be shown from changed (the rest is how it looks).
    if (req.body?.is_active !== undefined) {
      audit(req, 'signage.update', { screen_uuid: fresh.uuid, name: fresh.name, enabled: !!fresh.is_active });
    }
    if ((before?.allowed_ips || null) !== (fresh.allowed_ips || null)
      || (before?.allowed_countries || null) !== (fresh.allowed_countries || null)) {
      audit(req, 'signage.places', {
        screen_uuid: fresh.uuid,
        name: fresh.name,
        allowed_ips: fresh.allowed_ips || null,
        allowed_countries: fresh.allowed_countries || null,
      });
    }
    res.json({ screen: serializeScreen(fresh) });
  } catch (err) { next(err); }
});

// DELETE /api/signage/:uuid
router.delete('/:uuid', async (req, res, next) => {
  try {
    await deleteScreen(ctxFromRequest(req), req.params.uuid);
    audit(req, 'signage.delete', { screen_uuid: req.params.uuid });
    res.json({ success: true });
  } catch (err) { next(err); }
});

// POST /api/signage/:uuid/regenerate-token — issue a new token
router.post('/:uuid/regenerate-token', async (req, res, next) => {
  try {
    const token = await newScreenToken(ctxFromRequest(req), req.params.uuid);
    // Never the token.
    audit(req, 'signage.token', { screen_uuid: req.params.uuid });
    res.json({ token });
  } catch (err) { next(err); }
});

// ── Public endpoint (token-based, no auth) ──

/**
 * The active screen behind a token, if this request may see it: else null, and the caller
 * answers 404 as for an unknown token, so a refused device learns nothing. A refused feed
 * fetch is logged (`signage.blocked`); a refused picture is not, as a screen asks for one per
 * picture and would fill the log.
 */
async function openScreen(req, logRefusal) {
  const screen = await db('signage_screens')
    .where({ token_hash: hashToken(req.params.token), is_active: true })
    .first();
  if (!screen) return null;
  const ip = getClientIp(req);
  const decision = await screenAllows(screen, ip);
  if (decision.allowed) return screen;
  if (logRefusal) {
    logAuditFromReq(req, {
      action: 'signage.blocked',
      tenantId: screen.tenant_id,
      entityType: 'signage_screen',
      entityId: screen.id,
      details: { screen_uuid: screen.uuid, name: screen.name, reason: decision.reason },
      ip,
    });
  }
  return null;
}

/** The people a screen shows (its household's, and sensitive ones only if the screen says so). */
async function screenContacts(screen) {
  const contactUuids = parseJson(screen.contact_uuids, []);
  if (!contactUuids.length) return [];
  return db('contacts')
    .where({ tenant_id: screen.tenant_id })
    .whereNull('deleted_at')
    .whereIn('uuid', contactUuids)
    .modify((q) => { if (!screen.include_sensitive) q.where('is_sensitive', false); })
    .select('id', 'uuid', 'first_name', 'last_name');
}

/**
 * The posts a screen may show, by its filters (no order or limit): the feed reads from
 * these, and /media serves only pictures on them.
 */
function screenPosts(screen, contactIds) {
  const allowedVisibilities = screen.visibility_filter === 'shared'
    ? ['shared']
    : ['shared', 'family'];

  const query = db('posts')
    .where('posts.tenant_id', screen.tenant_id)
    .whereNull('posts.deleted_at')
    .whereIn('posts.visibility', allowedVisibilities)
    .where(function () {
      this.whereIn('posts.contact_id', contactIds)
        .orWhereIn('posts.id',
          db('post_contacts').whereIn('contact_id', contactIds).select('post_id'));
    });

  // Sensitive filter
  if (!screen.include_sensitive) {
    query.where('posts.is_sensitive', false);
    // Exclude posts where any tagged contact is sensitive
    query.whereNotExists(
      db('post_contacts')
        .join('contacts as sc', 'post_contacts.contact_id', 'sc.id')
        .whereRaw('post_contacts.post_id = posts.id')
        .where('sc.tenant_id', screen.tenant_id)
        .where('sc.is_sensitive', true),
    );
  }

  // Date range
  if (screen.days_back) {
    const since = new Date();
    since.setDate(since.getDate() - screen.days_back);
    query.where('posts.post_date', '>=', since.toISOString().split('T')[0]);
  }

  // Require something displayable:
  // - Slideshow always needs an image (nothing to show otherwise).
  // - Feed: if show_body is off, a text-only post would render as an
  //   empty dark card with just a date/name — exclude those too.
  const mustHaveImage = screen.display_mode === 'slideshow' || !screen.show_body;
  if (mustHaveImage) {
    query.whereExists(
      db('post_media')
        .whereRaw('post_media.post_id = posts.id')
        .where('post_media.file_type', 'like', 'image/%'),
    );
  } else {
    // Feed + show_body on: keep image posts AND pure text posts. Drop
    // video-only posts (they have a body but the actual content is the
    // video, which signage can't play) — i.e. require either an image
    // OR a body with no media at all.
    query.where(function () {
      this.whereExists(
        db('post_media')
          .whereRaw('post_media.post_id = posts.id')
          .where('post_media.file_type', 'like', 'image/%'),
      ).orWhere(function () {
        this.whereNotNull('posts.body')
          .andWhereNot('posts.body', '')
          .whereNotExists(
            db('post_media').whereRaw('post_media.post_id = posts.id'),
          );
      });
    });
  }
  return query;
}

// GET /api/signage/feed/:token — returns posts for the signage display
router.get('/feed/:token', async (req, res, next) => {
  try {
    const screen = await openScreen(req, true);
    if (!screen) {
      return res.status(404).json({ error: 'Screen not found or inactive' });
    }

    // Update last_accessed_at (fire-and-forget)
    markScreenSeen(screen.id).catch(() => {});

    const contacts = await screenContacts(screen);
    const contactIds = contacts.map(c => c.id);
    if (!contactIds.length) {
      return res.json({ config: screenConfig(screen), posts: [] });
    }
    const contactMap = new Map(contacts.map(c => [c.id, c]));

    const query = screenPosts(screen, contactIds);

    // Order + limit
    const orderCol = screen.shuffle ? db.raw('RAND()') : 'posts.post_date';
    const orderDir = screen.shuffle ? undefined : 'desc';
    // Fetch a pool so the client can stagger replacements: feed shows
    // max_posts at a time but rotates through the pool; slideshow advances
    // one slide at a time through the whole list.
    const limit = screen.display_mode === 'feed'
      ? Math.min(100, Math.max(screen.max_posts * 5, 30))
      : Math.min(200, screen.days_back ? 200 : 100);

    const posts = await query.clone()
      .select('posts.id', 'posts.body', 'posts.post_date', 'posts.contact_id', 'posts.author_contact_id', 'posts.portal_guest_id')
      .orderBy(orderCol, orderDir)
      .limit(limit);

    if (!posts.length) {
      return res.json({ config: screenConfig(screen), posts: [] });
    }

    const postIds = posts.map(p => p.id);

    // Media
    const media = await db('post_media')
      .whereIn('post_id', postIds)
      .where('file_type', 'like', 'image/%')
      .orderBy('sort_order')
      .select('post_id', 'file_path', 'thumbnail_path');
    const mediaByPost = new Map();
    for (const m of media) {
      if (!mediaByPost.has(m.post_id)) mediaByPost.set(m.post_id, []);
      mediaByPost.get(m.post_id).push({
        file_path: m.file_path,
        thumbnail_path: m.thumbnail_path,
      });
    }

    // Tagged contacts (for de-duplication and names)
    const tags = await db('post_contacts')
      .join('contacts', 'post_contacts.contact_id', 'contacts.id')
      .whereIn('post_contacts.post_id', postIds)
      .whereIn('post_contacts.contact_id', contactIds)
      .select('post_contacts.post_id', 'contacts.first_name', 'contacts.last_name');
    const tagsByPost = new Map();
    for (const t of tags) {
      if (!tagsByPost.has(t.post_id)) tagsByPost.set(t.post_id, []);
      tagsByPost.get(t.post_id).push({ first_name: t.first_name, last_name: t.last_name });
    }

    // Author names via author_contact_id
    const authorContactIds = [...new Set(posts.map(p => p.author_contact_id).filter(Boolean))];
    const authorMap = new Map();
    if (authorContactIds.length && screen.show_contact_name) {
      const authors = await db('contacts').whereIn('id', authorContactIds).select('id', 'first_name');
      for (const a of authors) authorMap.set(a.id, a.first_name);
    }
    // A guest's post (family portal) without a contact of their own: the guest's display name
    const guestIds = [...new Set(posts.filter(p => !p.author_contact_id && p.portal_guest_id).map(p => p.portal_guest_id))];
    const guestMap = new Map();
    if (guestIds.length && screen.show_contact_name) {
      const guests = await db('portal_guests').whereIn('id', guestIds).where('tenant_id', screen.tenant_id).select('id', 'display_name');
      for (const g of guests) guestMap.set(g.id, g.display_name);
    }

    // Reactions count
    let reactionsByPost = new Map();
    if (screen.show_reactions) {
      const reactions = await db('post_reactions')
        .whereIn('post_id', postIds)
        .groupBy('post_id')
        .select('post_id', db.raw('count(*) as count'));
      for (const r of reactions) reactionsByPost.set(r.post_id, Number(r.count));
    }

    // Comments (last 3)
    let commentsByPost = new Map();
    if (screen.show_comments) {
      const comments = await db('post_comments')
        .leftJoin('contacts as cc', 'post_comments.contact_id', 'cc.id')
        .leftJoin('portal_guests as pg', 'post_comments.portal_guest_id', 'pg.id')
        .whereIn('post_comments.post_id', postIds)
        .orderBy('post_comments.created_at', 'desc')
        .select('post_comments.post_id', 'post_comments.body',
          db.raw('COALESCE(cc.first_name, pg.display_name) as author_first'));
      // Group and take last 3 per post
      for (const c of comments) {
        if (!commentsByPost.has(c.post_id)) commentsByPost.set(c.post_id, []);
        const list = commentsByPost.get(c.post_id);
        if (list.length < 3) list.push({ body: c.body, author: c.author_first || '' });
      }
    }

    // De-duplicate: a post may match both via contact_id and via
    // post_contacts tag. The query already handles this because the OR
    // clause may return the same post_id once. But a post that is ABOUT
    // contact A and TAGGED with contact B (both in the screen's set)
    // should only appear once. The SQL already handles this naturally
    // since we query posts.id and each row is unique.

    const result = posts.map(p => {
      const aboutContact = p.contact_id ? contactMap.get(p.contact_id) : null;
      const tagged = tagsByPost.get(p.id) || [];
      // Collect all names associated with this post
      const names = [];
      if (aboutContact) names.push(aboutContact.first_name);
      for (const t of tagged) {
        if (!names.includes(t.first_name)) names.push(t.first_name);
      }

      return {
        body: screen.show_body ? p.body : null,
        post_date: screen.show_date ? p.post_date : null,
        contact_names: screen.show_contact_name ? names : null,
        author_name: screen.show_contact_name
          ? (authorMap.get(p.author_contact_id) || guestMap.get(p.portal_guest_id) || null)
          : null,
        images: mediaByPost.get(p.id) || [],
        reactions: screen.show_reactions ? (reactionsByPost.get(p.id) || 0) : null,
        comments: screen.show_comments ? (commentsByPost.get(p.id) || []) : null,
      };
    });

    // Cache header: private so shared CDN edge nodes don't cache family
    // data. Signage clients poll every N seconds themselves.
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ config: screenConfig(screen), posts: result });
  } catch (err) { next(err); }
});

function screenConfig(screen) {
  return {
    display_mode: screen.display_mode,
    slide_interval: screen.slide_interval,
    show_body: !!screen.show_body,
    show_contact_name: !!screen.show_contact_name,
    show_reactions: !!screen.show_reactions,
    show_comments: !!screen.show_comments,
    show_date: !!screen.show_date,
    max_posts: screen.max_posts,
    feed_layout: screen.feed_layout,
    multi_image: screen.multi_image,
    image_fit: screen.image_fit || 'contain',
  };
}

// GET /api/signage/media/:token?path=posts/uuid/file.webp — serve an image
// file for a signage screen, only one its feed can show (else 404). Uses a query
// param for the file path because Express 5 doesn't support catch-all wildcard
// params after named params.
import path from 'path';
import { config } from '../config/index.js';
import { createReadStream, existsSync } from 'fs';

router.get('/media/:token', async (req, res, next) => {
  try {
    const screen = await openScreen(req, false);
    if (!screen) return res.status(404).json({ error: 'Not found' });

    const relPath = req.query.path;
    if (!relPath || typeof relPath !== 'string' || relPath.includes('..')
      || relPath.startsWith('/') || relPath.startsWith('\\')
      || relPath.includes('\0')) {
      return res.status(400).json({ error: 'Invalid path' });
    }

    // Only a picture the screen's own feed can show: an image (or its thumbnail) on a post
    // of the screen's household that passes the screen's filters (screenPosts). The token
    // sits in other sites' frames, so it opens nothing else under /uploads.
    const stored = `/uploads/${relPath}`;
    const contactIds = (await screenContacts(screen)).map(c => c.id);
    const shown = contactIds.length > 0 && await screenPosts(screen, contactIds)
      .whereExists(
        db('post_media')
          .whereRaw('post_media.post_id = posts.id')
          .where('post_media.file_type', 'like', 'image/%')
          .where((w) => { w.where('post_media.file_path', stored).orWhere('post_media.thumbnail_path', stored); }),
      )
      .first('posts.id');
    if (!shown) return res.status(404).json({ error: 'Not found' });

    const uploadsDir = path.resolve(config.uploads?.dir || '/app/uploads');
    const absPath = path.join(uploadsDir, relPath);
    // Ensure resolved path is strictly inside uploadsDir (trailing sep
    // prevents /app/uploads-secret/ matching /app/uploads).
    if (!absPath.startsWith(uploadsDir + path.sep) || !existsSync(absPath)) {
      return res.status(404).json({ error: 'Not found' });
    }

    const ext = path.extname(absPath).toLowerCase();
    const mimeTypes = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif' };
    const mime = mimeTypes[ext] || 'application/octet-stream';

    res.set('Content-Type', mime);
    res.set('Cache-Control', 'public, max-age=3600');
    createReadStream(absPath).pipe(res);
  } catch (err) { next(err); }
});

export default router;
