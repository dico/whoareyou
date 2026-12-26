// Who may fetch which file under /uploads (app.js, after authenticate or portal auth).
// Every file lives in a folder named after what it belongs to: <kind>/<uuid>/<file>. The
// file is served only when that thing is in the caller's household and they may see it.
// A folder not listed here (temp/, or anything new) is refused: deny by default.
import { db } from '../db.js';
import { filterVisiblePosts } from '../utils/visibility.js';
import { ctxFromRequest } from '../platform/ctx.ts';
import { selfContactId, visibleOrders } from '../domain/gifts/access.ts';
import { guestMaySeeProduct } from '../domain/gifts/queries.ts';
import { guestSafePosts } from '../domain/posts/access.ts';

const TABLE = {
  contacts: 'contacts',
  posts: 'posts',
  books: 'book_jobs',
  products: 'gift_products',
  gifts: 'gift_orders',
  companies: 'companies',
};

const denied = (res) => res.status(403).json({ error: 'Access denied' });

export async function uploadsAccess(req, res, next) {
  try {
    const filePath = req.path; // e.g. /contacts/{uuid}/photo.webp or /posts/{uuid}/media.webp
    let decoded;
    try {
      decoded = decodeURIComponent(filePath);
    } catch {
      return denied(res);
    }
    // Never out of the folder it was let into (express.static refuses .. as well)
    if (decoded.split(/[\\/]/).some((part) => part === '..' || part === '.')) return denied(res);
    const match = filePath.match(/^\/([a-z]+)\/([a-f0-9-]+)\/./);
    if (!match || !Object.hasOwn(TABLE, match[1])) return denied(res);
    const [, type, uuid] = match;
    const record = await db(TABLE[type]).where({ uuid, tenant_id: req.tenantId }).first();
    if (!record) return denied(res);

    // Book cover files are only served to the book's owner, never to portal guests
    if (type === 'books' && (req.portal || record.user_id !== req.user?.id)) return denied(res);
    // A gift's photo follows the gift: never for portal guests, and for members only a gift
    // they may see (a surprise stays hidden from the person it is for).
    if (type === 'gifts') {
      if (req.portal) return denied(res);
      const ctx = ctxFromRequest(req);
      const visible = await db('gift_orders')
        .where('gift_orders.id', record.id)
        .modify(visibleOrders(ctx, await selfContactId(ctx)))
        .first('gift_orders.id');
      if (!visible) return denied(res);
    }
    // A product's picture: for a portal guest only on a wish they see (Ønskelister,
    // domain/gifts/queries.ts guestMaySeeProduct), never the family's other products.
    if (type === 'products' && req.portal && !(await guestMaySeeProduct(ctxFromRequest(req), record.id))) {
      return denied(res);
    }
    // Portal guests: verify the file belongs to an allowed contact
    // Allow thumbnail avatars for all tenant contacts (needed for comment/reaction avatars)
    const isThumbnail = /\/_?photo_.*_thumb\.\w+$/.test(filePath);
    if (req.portal && type === 'contacts' && !isThumbnail && !req.portal.contactIds.includes(record.id)) {
      return denied(res);
    }
    // Never a sensitive or deleted person's picture in the portal, not even the small one
    // (docs/security-access.md, «Never in the family portal»).
    if (req.portal && type === 'contacts' && (record.is_sensitive || record.deleted_at)) return denied(res);
    // Post media follows post visibility: main-app users only get files from
    // posts they can see (private/circle posts stay with their audience).
    if (!req.portal && type === 'posts') {
      const visible = await db('posts').where({ id: record.id }).modify(filterVisiblePosts(req)).first();
      if (!visible) return denied(res);
    }
    if (req.portal && type === 'posts') {
      // The same posts as in the portal's feed: shared, not deleted, nobody sensitive in them
      const safe = await db('posts').where('posts.id', record.id).whereNull('posts.deleted_at').modify(guestSafePosts).first('posts.id');
      if (!safe) return denied(res);
      const postContact = record.contact_id;
      const tagged = await db('post_contacts')
        .where({ post_id: record.id })
        .whereIn('contact_id', req.portal.contactIds)
        .first();
      if (!req.portal.contactIds.includes(postContact) && !tagged) return denied(res);
    }
    next();
  } catch (err) {
    next(err);
  }
}
