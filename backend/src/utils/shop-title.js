// A product's name from a shop's page title: «U.S. Polo Assn. DHM Pique Polo Blå til Gutt |
// Kids Brand Store» → «U.S. Polo Assn. DHM Pique Polo Blå til Gutt». The tail after the last
// « | », « – », « — » or « - » goes when it is the shop: the page's og:site_name, or the
// shop's domain (kidsbrandstore.no ≈ «Kids Brand Store»), compared without case, spaces or
// punctuation. Anything else after a dash stays («Logitech G316 - hvit»). The extension
// (extension/extract.js) does the same in the browser.

// «Elkjøp» ≈ elkjop.no: ø, æ and å as domains spell them
const squash = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '');

/** The shop's own name from its address: «www.kidsbrandstore.no» → «kidsbrandstore». */
function domainName(url) {
  try {
    const parts = new URL(url).hostname.replace(/^www\./, '').split('.');
    return parts.length > 1 ? parts[parts.length - 2] : parts[0];
  } catch {
    return '';
  }
}

/**
 * @param {string} title the page's og:title or <title>
 * @param {{ siteName?: string | null, url?: string }} shop
 * @returns {string}
 */
export function productNameFromTitle(title, { siteName = null, url = '' } = {}) {
  let name = String(title ?? '').replace(/\s+/g, ' ').trim();
  const names = [squash(siteName), squash(domainName(url))].filter((n) => n.length >= 3);
  if (!names.length) return name;
  // At most twice: «Jakke | Barn | Kids Brand Store» loses only the shop, «Barn» stays.
  for (let i = 0; i < 2; i++) {
    const m = /^(.*\S)\s+[|–—-]\s+(.+)$/.exec(name);
    if (!m) break;
    const tail = squash(m[2]);
    // The shop's name, maybe with more after it («Kids Brand Store Norge»), or most of it
    const isShop =
      tail.length > 0 &&
      names.some((n) => tail.startsWith(n) || (n.startsWith(tail) && tail.length >= n.length * 0.6));
    if (!isShop) break;
    name = m[1].trim();
  }
  return name;
}
