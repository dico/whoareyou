// v1's gift routes. They read with domain/gifts/queries.ts and write through
// domain/gifts/service.ts, so v1 and v2 share the same rules and events. Only
// the product page scraper lives here: it reads a shop's page, not the database.
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { AppError } from '../utils/errors.js';
import { decodeHtmlEntities } from '../utils/html-entities.js';
import { productNameFromTitle } from '../utils/shop-title.js';
import { config } from '../config/index.js';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { allowedUrl, fetchPublicPage } from '../platform/remote-image.ts';
import {
  GiftEventInput, GiftEventPatch, GiftNoteInput, GiftOrderInput, GiftOrderPatch, GiftProductInput, GiftProductLinkInput,
  GiftProductPatch, GiftStatusPatch, WishlistInput, WishlistItemInput, WishlistItemPatch, WishlistShareInput,
} from '../contracts.ts';
import {
  eventDetail, listEvents, listOrders, listProducts, listShares, listWishlists, productDetail, productLinks,
  wishlistDetail,
} from '../domain/gifts/queries.ts';
import {
  addProductLink, addWish, createEvent, createOrder, createProduct, createShare, createWishlist, deleteEvent,
  deleteOrder, deleteProduct, deleteProductLink, deleteShare, deleteWish, saveProductImage, setOrderStatus,
  updateEvent, updateOrder, updateProduct, updateShare, updateWish,
} from '../domain/gifts/service.ts';
import { saveOrderImage } from '../domain/gifts/plan-writes.ts';
import { saveGiftNote } from '../domain/gifts/notes.ts';

const router = Router();
const ctx = (req) => ctxFromRequest(req);
const text = (v) => (typeof v === 'string' ? v : undefined);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A <meta> value by property= or name= (teknikkdeler.no writes name="og:image"), either order. */
export function metaContent(html, ...keys) {
  for (const key of keys) {
    const k = escapeRe(key);
    const value =
      html.match(new RegExp(`<meta[^>]*(?:property|name)=["']${k}["'][^>]*content=["']([^"']+)["']`, 'i'))?.[1] ||
      html.match(new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["']${k}["']`, 'i'))?.[1];
    if (value) return value;
  }
  return undefined;
}

/**
 * The page's schema.org Product (JSON-LD), as { name, image, price }: also inside @graph or a
 * list. Shops without og:image or a price tag often have it here.
 */
export function jsonLdProduct(html) {
  const blocks = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  const isProduct = (o) => o && typeof o === 'object' && [].concat(o['@type']).includes('Product');
  const find = (o) => {
    if (Array.isArray(o)) return o.map(find).find(Boolean);
    if (!o || typeof o !== 'object') return undefined;
    if (isProduct(o)) return o;
    return o['@graph'] ? find(o['@graph']) : undefined;
  };
  for (const [, body] of blocks) {
    let product;
    try {
      product = find(JSON.parse(body.trim()));
    } catch {
      continue;
    }
    if (!product) continue;
    const first = (v) => (Array.isArray(v) ? v[0] : v);
    const image = first(product.image);
    const offer = first(product.offers);
    const price = parseFloat(String(offer?.price ?? offer?.lowPrice ?? '').replace(',', '.'));
    return {
      name: typeof product.name === 'string' ? product.name : null,
      image: typeof image === 'string' ? image : typeof image?.url === 'string' ? image.url : null,
      price: Number.isFinite(price) && price > 0 ? price : null,
    };
  }
  return null;
}

// ════════════════════════════════════════════
// PRODUCTS
// ════════════════════════════════════════════

// GET /api/gifts/products — search/list products
router.get('/products', async (req, res) => {
  res.json(
    await listProducts(ctx(req), {
      search: text(req.query.search),
      url: text(req.query.url),
      limit: text(req.query.limit)
    })
  );
});

// GET /api/gifts/products/scrape — extract metadata from URL (MUST be before :uuid)
router.get('/products/scrape', async (req, res, next) => {
  try {
    const { url } = req.query;
    if (!url) throw new AppError('URL is required', 400);

    // SSRF protection: only public http(s) addresses, on every connection and redirect
    // (platform/remote-image.ts). A refused address is a 400.
    if (typeof url !== 'string') throw new AppError('Invalid URL', 400);
    allowedUrl(url);

    const result = { url, title: '', image_url: '', price: null };

    try {
      const { html } = await fetchPublicPage(
        url,
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      );

      const ld = jsonLdProduct(html);

      // og:title, the product's name in JSON-LD, or <title>
      const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
      const siteName = metaContent(html, 'og:site_name');
      result.title = metaContent(html, 'og:title') || ld?.name || titleTag || '';
      // «Polo til gutt | Kids Brand Store» → «Polo til gutt» (utils/shop-title.js)
      result.title = productNameFromTitle(decodeHtmlEntities(result.title), {
        siteName: siteName ? decodeHtmlEntities(siteName) : null,
        url,
      });

      // Detect bot-blocked pages and discard results
      // («Client Challenge»: Clas Ohlson; «Pardon Our Interruption»: Imperva; «Attention Required»: Cloudflare)
      const blockedPatterns = /security checkpoint|access denied|captcha|just a moment|cloudflare|verify you are human|client challenge|attention required|pardon our interruption|are you a robot|bot protection|request unsuccessful|robot check/i;
      if (blockedPatterns.test(result.title) || blockedPatterns.test(html.slice(0, 2000))) {
        result.title = '';
        result.blocked = true;
      }

      // og:image, else JSON-LD's; not logos or favicons
      const image = [metaContent(html, 'og:image'), ld?.image].find(
        (src) => src && !/apple-touch-icon|favicon|logo/i.test(src),
      );
      if (image) result.image_url = decodeHtmlEntities(image);

      // Price: the meta tags, else JSON-LD's offer
      const priceMatch = metaContent(html, 'product:price:amount', 'og:price:amount');
      result.price = (priceMatch && parseFloat(priceMatch.replace(',', '.'))) || ld?.price || null;

      // Extract description
      const ogDesc = metaContent(html, 'og:description', 'description');
      if (ogDesc) result.description = decodeHtmlEntities(ogDesc).replace(/\s+/g, ' ').trim();
    } catch (err) {
      // An address inside (perhaps after a redirect) is refused; any other failure
      // is silent — return what we have
      if (err instanceof AppError && err.statusCode === 400) throw err;
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/gifts/products/:uuid — product detail with history
router.get('/products/:uuid', async (req, res) => {
  res.json(await productDetail(ctx(req), req.params.uuid));
});

// POST /api/gifts/products — create product
router.post('/products', async (req, res) => {
  res.status(201).json(await createProduct(ctx(req), parse(GiftProductInput, req.body)));
});

// PUT /api/gifts/products/:uuid — update product
router.put('/products/:uuid', async (req, res) => {
  await updateProduct(ctx(req), req.params.uuid, parse(GiftProductPatch, req.body));
  res.json({ message: 'Product updated' });
});

// DELETE /api/gifts/products/:uuid — delete product
router.delete('/products/:uuid', async (req, res) => {
  await deleteProduct(ctx(req), req.params.uuid);
  res.json({ message: 'Product deleted' });
});

const productUpload = multer({
  dest: path.join(config.uploads.dir, 'temp'),
  limits: { fileSize: config.uploads.maxFileSize },
  fileFilter: (req, file, cb) => {
    // Accept any image/* mimetype — sharp validates the actual file contents.
    // Some sources send non-standard types like image/jpg or image/pjpeg.
    if (file.mimetype?.startsWith('image/')) cb(null, true);
    else cb(new AppError('Only images allowed', 400));
  },
});

// POST /api/gifts/products/:uuid/image — upload product image (drag-and-drop, camera)
router.post('/products/:uuid/image', productUpload.single('image'), async (req, res) => {
  try {
    if (!req.file) throw new AppError('No file uploaded', 400);
    res.json(await saveProductImage(ctx(req), req.params.uuid, req.file));
  } finally {
    if (req.file) try { await fs.unlink(req.file.path); } catch { /* ignore */ }
  }
});

// GET /api/gifts/products/:uuid/links
router.get('/products/:uuid/links', async (req, res) => {
  res.json(await productLinks(ctx(req), req.params.uuid));
});

// POST /api/gifts/products/:uuid/links
router.post('/products/:uuid/links', async (req, res) => {
  res.status(201).json(await addProductLink(ctx(req), req.params.uuid, parse(GiftProductLinkInput, req.body)));
});

// DELETE /api/gifts/products/links/:id
router.delete('/products/links/:id', async (req, res) => {
  await deleteProductLink(ctx(req), Number(req.params.id));
  res.json({ message: 'Link deleted' });
});

// ════════════════════════════════════════════
// EVENTS
// ════════════════════════════════════════════

// GET /api/gifts/events — list events
router.get('/events', async (req, res) => {
  res.json(await listEvents(ctx(req), { year: text(req.query.year), type: text(req.query.type) }));
});

// GET /api/gifts/events/:uuid — event detail with gifts
router.get('/events/:uuid', async (req, res) => {
  res.json(await eventDetail(ctx(req), req.params.uuid));
});

// POST /api/gifts/events — create event
router.post('/events', async (req, res) => {
  res.status(201).json(await createEvent(ctx(req), parse(GiftEventInput, req.body)));
});

// PUT /api/gifts/events/:uuid — update event
router.put('/events/:uuid', async (req, res) => {
  await updateEvent(ctx(req), req.params.uuid, parse(GiftEventPatch, req.body));
  res.json({ message: 'Event updated' });
});

// DELETE /api/gifts/events/:uuid — delete event
router.delete('/events/:uuid', async (req, res) => {
  await deleteEvent(ctx(req), req.params.uuid);
  res.json({ message: 'Event deleted' });
});

// ════════════════════════════════════════════
// ORDERS (GIFTS)
// ════════════════════════════════════════════

// GET /api/gifts/orders — list orders
router.get('/orders', async (req, res) => {
  const q = req.query;
  res.json(await listOrders(ctx(req), {
    event_uuid: text(q.event_uuid), contact_uuid: text(q.contact_uuid), status: text(q.status),
    type: text(q.type), limit: text(q.limit),
  }));
});

// POST /api/gifts/orders — create gift order
router.post('/orders', async (req, res) => {
  res.status(201).json(await createOrder(ctx(req), parse(GiftOrderInput, req.body)));
});

// PUT /api/gifts/orders/:uuid — update gift order
router.put('/orders/:uuid', async (req, res) => {
  await updateOrder(ctx(req), req.params.uuid, parse(GiftOrderPatch, req.body));
  res.json({ message: 'Gift updated' });
});

// PATCH /api/gifts/orders/:uuid/status — quick status change
router.patch('/orders/:uuid/status', async (req, res) => {
  const { status } = parse(GiftStatusPatch, req.body);
  const { visibility } = await setOrderStatus(ctx(req), req.params.uuid, status);
  res.json({ message: 'Status updated', visibility });
});

// POST /api/gifts/orders/:uuid/image — a photo of the gift itself (v2's «Fått»)
router.post('/orders/:uuid/image', productUpload.single('image'), async (req, res) => {
  try {
    if (!req.file) throw new AppError('No file uploaded', 400);
    res.json(await saveOrderImage(ctx(req), req.params.uuid, req.file));
  } finally {
    if (req.file) try { await fs.unlink(req.file.path); } catch { /* ignore */ }
  }
});

// DELETE /api/gifts/orders/:uuid — delete gift order
router.delete('/orders/:uuid', async (req, res) => {
  await deleteOrder(ctx(req), req.params.uuid);
  res.json({ message: 'Gift deleted' });
});

// PUT /api/gifts/notes — the gift note about a person or group («Gavenotat»); empty clears it
router.put('/notes', async (req, res) => {
  await saveGiftNote(ctx(req), parse(GiftNoteInput, req.body));
  res.json({ success: true });
});

// ════════════════════════════════════════════
// WISHLISTS
// ════════════════════════════════════════════

// GET /api/gifts/wishlists — list all wishlists (with item counts)
router.get('/wishlists', async (req, res) => {
  res.json(await listWishlists(ctx(req), { contact_uuid: text(req.query.contact_uuid) }));
});

// GET /api/gifts/wishlists/:uuid — wishlist detail with items; ?bought=1 on your own list
// shows the wishes someone else marked as bought by hand («Vis det som er kjøpt»)
router.get('/wishlists/:uuid', async (req, res) => {
  res.json(await wishlistDetail(ctx(req), req.params.uuid, { bought: req.query.bought === '1' }));
});

// POST /api/gifts/wishlists — create wishlist
router.post('/wishlists', async (req, res) => {
  res.status(201).json(await createWishlist(ctx(req), parse(WishlistInput, req.body)));
});

// ── Wishlist share links ──
// A share is a public token covering one or more contacts (one person or
// the whole family). See routes/public-wishlists.js for the public side.

// GET /api/gifts/wishlist-shares — all share links in the tenant with their people
router.get('/wishlist-shares', async (req, res) => {
  res.json(await listShares(ctx(req)));
});

// POST /api/gifts/wishlist-shares — create a share link { contact_uuids }
router.post('/wishlist-shares', async (req, res) => {
  res.status(201).json(await createShare(ctx(req), parse(WishlistShareInput, req.body)));
});

// PUT /api/gifts/wishlist-shares/:uuid — change who the link covers (same URL)
router.put('/wishlist-shares/:uuid', async (req, res) => {
  await updateShare(ctx(req), req.params.uuid, parse(WishlistShareInput, req.body));
  res.json({ success: true });
});

// DELETE /api/gifts/wishlist-shares/:uuid — revoke; the link stops working
router.delete('/wishlist-shares/:uuid', async (req, res) => {
  await deleteShare(ctx(req), req.params.uuid);
  res.json({ success: true });
});

// POST /api/gifts/wishlists/:uuid/items — add item
router.post('/wishlists/:uuid/items', async (req, res) => {
  res.status(201).json(await addWish(ctx(req), req.params.uuid, parse(WishlistItemInput, req.body)));
});

// PUT /api/gifts/wishlists/:uuid/items/:id — update item
router.put('/wishlists/:uuid/items/:id', async (req, res) => {
  await updateWish(ctx(req), req.params.uuid, Number(req.params.id), parse(WishlistItemPatch, req.body));
  res.json({ message: 'Item updated' });
});

// DELETE /api/gifts/wishlists/:uuid/items/:id — delete item
router.delete('/wishlists/:uuid/items/:id', async (req, res) => {
  await deleteWish(ctx(req), req.params.uuid, Number(req.params.id));
  res.json({ message: 'Item deleted' });
});

export default router;
