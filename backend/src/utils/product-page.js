// A shop's product page → { title, image_url, price, description, blocked } for
// GET /api/gifts/products/scrape. Generic rules only, no code per shop: og: meta tags (by
// property= or name=), schema.org JSON-LD (Product or ProductGroup, also in @graph or
// mainEntity), and microdata's itemprop="price". A page that is not the product (an error
// status, a bot check, a rate limit) is `blocked`, so the app asks the browser extension
// instead and never saves «Too many requests» as a name. Checked against the family's own
// shops (elkjop, power, netonnet, xxl, tilbords, multicom …) in December 2026.
import { decodeHtmlEntities } from './html-entities.js';
import { productNameFromTitle } from './shop-title.js';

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

const first = (v) => (Array.isArray(v) ? v[0] : v);

/** «1 299,00» or 1299 → 1299; nothing, 0 or text → null. */
function amount(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = parseFloat(String(value).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** An offer's price: price, lowPrice, or priceSpecification's (netonnet, xxl). */
function offerPrice(offers) {
  for (const offer of [].concat(offers ?? [])) {
    if (!offer || typeof offer !== 'object') continue;
    const price =
      amount(offer.price) ?? amount(offer.lowPrice) ?? amount(first(offer.priceSpecification)?.price);
    if (price) return price;
  }
  return null;
}

/**
 * The page's schema.org Product as { name, image, price }: a ProductGroup (xxl, partyking)
 * counts, with the price of its first variant; also inside @graph, a list or mainEntity. The
 * script's type may come HTML-encoded (tilbords.no: ld&#x2B;json).
 */
export function jsonLdProduct(html) {
  const blocks = html.matchAll(
    /<script[^>]*type=["']application\/ld(?:\+|&#x2B;|&#43;)json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  const isProduct = (o) => [].concat(o['@type']).some((t) => t === 'Product' || t === 'ProductGroup');
  const find = (o, depth = 0) => {
    if (depth > 4) return undefined;
    if (Array.isArray(o)) return o.map((x) => find(x, depth + 1)).find(Boolean);
    if (!o || typeof o !== 'object') return undefined;
    if (isProduct(o)) return o;
    return find(o['@graph'], depth + 1) ?? find(o.mainEntity, depth + 1);
  };
  for (const [, body] of blocks) {
    let product;
    try {
      product = find(JSON.parse(body.trim()));
    } catch {
      continue;
    }
    if (!product) continue;
    const variant = first(product.hasVariant);
    const image = first(product.image) ?? first(variant?.image);
    return {
      name: typeof product.name === 'string' ? product.name : null,
      image: typeof image === 'string' ? image : typeof image?.url === 'string' ? image.url : null,
      price: offerPrice(product.offers) ?? offerPrice(variant?.offers),
    };
  }
  return null;
}

// A bot check or a «not you» page, by its title or text (not its scripts: power.no loads
// reCAPTCHA on every product page).
// («Client Challenge»: Clas Ohlson; «Pardon Our Interruption»: Imperva; «Attention Required»: Cloudflare)
const BLOCKED =
  /security checkpoint|access (?:is )?denied|captcha|just a moment|cloudflare|verify you are human|client challenge|attention required|pardon our interruption|are you a robot|bot protection|request unsuccessful|robot check|too many requests/i;

/** The page's visible text at the start, without scripts, styles and tags. */
function visibleText(html) {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 2000);
}

/**
 * @typedef {{ title: string, image_url: string, price: number | null, description?: string, blocked?: boolean }} ProductPage
 */

/**
 * @param {string} html
 * @param {{ url: string, status?: number }} page the address asked for, and the answer's status
 * @returns {ProductPage}
 */
export function readProductPage(html, { url, status = 200 }) {
  /** @type {ProductPage} */
  const result = { title: '', image_url: '', price: null };
  // 403, 404, 429 (Shopify's «Too many requests»), 5xx: not the product
  if (status >= 400) return { ...result, blocked: true };

  const ld = jsonLdProduct(html);

  // og:title, the product's name in JSON-LD, or <title>
  const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  const siteName = metaContent(html, 'og:site_name');
  // «Polo til gutt | Kids Brand Store» → «Polo til gutt» (utils/shop-title.js)
  result.title = productNameFromTitle(decodeHtmlEntities(metaContent(html, 'og:title') || ld?.name || titleTag || ''), {
    siteName: siteName ? decodeHtmlEntities(siteName) : null,
    url,
  });

  // The text only when the page has no product data: a real product page may say «protected
  // by reCAPTCHA» at the bottom.
  const productData = Boolean(ld || metaContent(html, 'og:image', 'og:title'));
  if (
    BLOCKED.test(result.title) ||
    BLOCKED.test(decodeHtmlEntities(titleTag ?? '')) ||
    (!productData && BLOCKED.test(visibleText(html)))
  ) {
    return { ...result, title: '', blocked: true };
  }

  // og:image, else JSON-LD's; not logos or favicons
  const image = [metaContent(html, 'og:image'), ld?.image].find(
    (src) => src && !/apple-touch-icon|favicon|logo/i.test(src),
  );
  if (image) result.image_url = decodeHtmlEntities(image);

  // Price: the meta tags, JSON-LD's offer, or microdata (elektroimportoren.no)
  const microdata =
    html.match(/<[^>]*itemprop=["']price["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<[^>]*content=["']([^"']+)["'][^>]*itemprop=["']price["']/i)?.[1];
  result.price = amount(metaContent(html, 'product:price:amount', 'og:price:amount')) ?? ld?.price ?? amount(microdata);

  const description = metaContent(html, 'og:description', 'description');
  if (description) result.description = decodeHtmlEntities(description).replace(/\s+/g, ' ').trim();
  return result;
}
