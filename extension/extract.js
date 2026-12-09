// Reads the product on the page the owner is looking at, in their own browser (so a shop's
// bot check has already let them in). Runs inside the tab via chrome.scripting.executeScript
// ({ func }), so it must stay self-contained: no imports, no outside variables, only the
// page's own `document` and `location`. The test (test/extract.test.mjs) runs it the same way
// in Chromium.
//
// What it looks for, best first:
//   1. JSON-LD: a schema.org Product (also inside @graph, ProductGroup → hasVariant)
//   2. Microdata: [itemtype*="schema.org/Product"] with itemprop name/image/price
//   3. Meta tags: og:title, og:image, product:price:amount, twitter:*
//   4. The page itself: <h1>, <title>, the largest picture
//
// Returns { v: 1, kind: 'product', url, name, image_url, images, price, currency, shop, source }.
// `kind` leaves room for other things later (a person's profile, a job history).

export function extractProduct() {
  const clean = (s) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim();

  const absolute = (u) => {
    if (!u || typeof u !== 'string') return null;
    try {
      const url = new URL(u.trim(), location.href);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch {
      return null;
    }
  };

  // «1 299,-», «kr 1.299,50», «1299.00», «1,299.00» → a number; nothing sensible → null
  const parsePrice = (v) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
    let s = String(v)
      .replace(/[\s  ]/g, '')
      .replace(/[^\d.,]/g, '')
      .replace(/[.,]+$/, '');
    if (!s) return null;
    const comma = s.lastIndexOf(',');
    const dot = s.lastIndexOf('.');
    if (comma > -1 && dot > -1) {
      // Both: the last one is the decimal mark
      s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (comma > -1 || dot > -1) {
      const mark = comma > -1 ? ',' : '.';
      const parts = s.split(mark);
      // One mark followed by exactly three digits, or several marks: thousands
      const thousands = parts.length > 2 || parts[parts.length - 1].length === 3;
      s = thousands ? parts.join('') : parts.join('.');
    }
    const n = Number.parseFloat(s);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  };

  const meta = (...keys) => {
    for (const k of keys) {
      const el = document.querySelector(
        `meta[property="${k}"], meta[name="${k}"], meta[itemprop="${k}"]`
      );
      const v = el?.getAttribute('content');
      if (v && v.trim()) return v.trim();
    }
    return null;
  };

  const images = [];
  const addImage = (u) => {
    const a = absolute(typeof u === 'string' ? u : (u?.url ?? u?.contentUrl ?? null));
    if (a && !/favicon|apple-touch-icon|\/logo[^/]*$|sprite|placeholder/i.test(a) && !images.includes(a)) {
      images.push(a);
    }
  };

  let name = null;
  let price = null;
  let currency = null;
  let source = 'page';

  // 1. JSON-LD
  const products = [];
  const isProduct = (node) =>
    []
      .concat(node['@type'] ?? [])
      .map((t) => String(t).replace(/^.*[/#]/, ''))
      .some((t) => /^(Product|ProductGroup|IndividualProduct|ProductModel|Book|Vehicle)$/i.test(t));
  const walk = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 6) return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
    if (isProduct(node)) products.push(node);
    for (const key of ['@graph', 'mainEntity', 'itemReviewed', 'about']) {
      if (node[key]) walk(node[key], depth + 1);
    }
  };
  for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walk(JSON.parse(el.textContent ?? ''));
    } catch {
      /* a shop's broken JSON-LD: skip it */
    }
  }
  const offerOf = (offers) => {
    for (const o of [].concat(offers ?? [])) {
      if (!o || typeof o !== 'object') continue;
      const p = parsePrice(o.price ?? o.lowPrice ?? o.priceSpecification?.price);
      if (p) return { price: p, currency: o.priceCurrency ?? o.priceSpecification?.priceCurrency ?? null };
    }
    return null;
  };
  const product = products[0];
  if (product) {
    source = 'jsonld';
    name = clean(product.name) || null;
    [].concat(product.image ?? []).forEach(addImage);
    const variant = [].concat(product.hasVariant ?? [])[0];
    if (variant) {
      if (!images.length) [].concat(variant.image ?? []).forEach(addImage);
      name = name || clean(variant.name) || null;
    }
    const offer = offerOf(product.offers) ?? offerOf(variant?.offers);
    if (offer) ({ price, currency } = offer);
  }

  // 2. Microdata
  const scope = document.querySelector('[itemtype*="schema.org/Product"]');
  if (scope) {
    const prop = (p) => scope.querySelector(`[itemprop="${p}"]`);
    const value = (el) =>
      el?.getAttribute('content') ?? el?.getAttribute('src') ?? el?.getAttribute('href') ?? el?.textContent;
    if (!name && prop('name')) name = clean(value(prop('name'))) || null;
    if (!images.length) scope.querySelectorAll('[itemprop="image"]').forEach((el) => addImage(value(el)));
    if (!price && prop('price')) {
      price = parsePrice(value(prop('price')));
      currency = currency ?? (prop('priceCurrency')?.getAttribute('content') || null);
    }
    if (source === 'page' && (name || price)) source = 'microdata';
  }

  // 3. Meta tags
  const siteName = meta('og:site_name');
  if (!name) {
    const title = meta('og:title', 'twitter:title');
    if (title) {
      name = clean(title);
      if (source === 'page') source = 'meta';
    }
  }
  if (!images.length) {
    [meta('og:image:secure_url'), meta('og:image'), meta('twitter:image'), meta('twitter:image:src')].forEach(
      addImage
    );
    addImage(document.querySelector('link[rel="image_src"]')?.getAttribute('href'));
  }
  if (!price) {
    price = parsePrice(meta('product:price:amount', 'og:price:amount', 'price'));
    currency = currency ?? meta('product:price:currency', 'og:price:currency', 'priceCurrency');
  }

  // 4. The page itself
  if (!name) name = clean(document.querySelector('h1')?.textContent) || clean(document.title) || null;
  if (!images.length) {
    let best = null;
    let bestArea = 0;
    for (const img of document.images) {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const area = w * h;
      if (w >= 200 && h >= 200 && area > bestArea) {
        best = img.currentSrc || img.src;
        bestArea = area;
      }
    }
    addImage(best);
  }

  // «Polo til gutt | Kids Brand Store» → «Polo til gutt» when the tail is the shop: its
  // og:site_name or its domain, without case, spaces or punctuation (as the server does,
  // backend/src/utils/shop-title.js). «Logitech G316 - hvit» stays.
  if (name) {
    const squash = (s) =>
      String(s ?? '')
        .toLowerCase()
        .replace(/ø/g, 'o')
        .replace(/æ/g, 'ae')
        .normalize('NFKD')
        .replace(/[^a-z0-9]/g, '');
    const host = location.hostname.replace(/^www\./, '').split('.');
    const shops = [squash(siteName), squash(host.length > 1 ? host[host.length - 2] : host[0])].filter(
      (n) => n.length >= 3
    );
    name = clean(name);
    for (let i = 0; i < 2 && shops.length; i++) {
      const m = /^(.*\S)\s+[|–—-]\s+(.+)$/.exec(name);
      if (!m) break;
      const tail = squash(m[2]);
      const isShop =
        tail.length > 0 &&
        shops.some((n) => tail.startsWith(n) || (n.startsWith(tail) && tail.length >= n.length * 0.6));
      if (!isShop) break;
      name = m[1].trim();
    }
    name = name || null;
  }

  // The address the owner sees, without trackers (utm_*, gclid …); a variant (?v=) stays
  const url = new URL(location.href);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|gclid$|gbraid$|wbraid$|fbclid$|msclkid$|mc_cid$|mc_eid$|_ga$|igshid$)/i.test(key)) {
      url.searchParams.delete(key);
    }
  }

  return {
    v: 1,
    kind: 'product',
    url: url.href,
    name,
    image_url: images[0] ?? null,
    images: images.slice(0, 8),
    price,
    currency: currency ? String(currency).toUpperCase().slice(0, 3) : null,
    shop: location.hostname.replace(/^www\./, ''),
    source
  };
}
