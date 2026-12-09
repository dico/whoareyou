// «Legg til fra nettbutikk» (/gifts/add): what the Chrome extension («Legg til i WhoareYou»,
// extension/) read from a shop's page in the owner's own browser, so shops that turn the
// server away (elkjop.no, multicom.no …) work too. It comes in the address's #fragment as
// base64url JSON (#p=…), so it never reaches a server log and survives the sign-in screen.
// Nothing from it is trusted: every field is checked here, and anything odd is dropped.
import { nameFromUrl } from './gifts.ts';

/** A product as the page offers it to save: checked, with the pictures to choose from. */
export type ImportedProduct = {
  url: string;
  name: string;
  /** Web addresses (https/http) only, the best first, at most 8. */
  images: string[];
  price: number | null;
  /** ISO 4217 (NOK, EUR …) when the shop said. */
  currency: string | null;
  /** The shop's host name without www («elkjop.no»). */
  shop: string;
};

function webUrl(value: unknown, max = 2048): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > max) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function fromBase64Url(text: string): string {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** The product in a #p=… fragment (location.hash), or null when there is none or it is not one. */
export function productFromHash(hash: string): ImportedProduct | null {
  const encoded = new URLSearchParams(hash.replace(/^#/, '')).get('p');
  if (!encoded || encoded.length > 60_000) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(encoded));
  } catch {
    return null;
  }
  return productFromData(raw);
}

/**
 * What the extension read from a shop's page (extractProduct() in extension/extract.js: in the
 * #p= fragment, or the answer to lib/api/extension.ts), checked field by field; null when it
 * is not a product with a web address.
 */
export function productFromData(raw: unknown): ImportedProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data.v !== 1 || data.kind !== 'product') return null;

  const url = webUrl(data.url);
  if (!url) return null;

  const name =
    typeof data.name === 'string' && data.name.trim()
      ? data.name.replace(/\s+/g, ' ').trim().slice(0, 300)
      : nameFromUrl(url).slice(0, 300);

  const images: string[] = [];
  const listed: unknown[] = Array.isArray(data.images) ? (data.images as unknown[]) : [];
  for (const candidate of [data.image_url, ...listed]) {
    const image = webUrl(candidate);
    if (image && !images.includes(image)) images.push(image);
    if (images.length === 8) break;
  }

  const price =
    typeof data.price === 'number' &&
    Number.isFinite(data.price) &&
    data.price > 0 &&
    data.price < 1e8
      ? Math.round(data.price * 100) / 100
      : null;

  const currency =
    typeof data.currency === 'string' && /^[A-Za-z]{3}$/.test(data.currency.trim())
      ? data.currency.trim().toUpperCase()
      : null;

  return { url, name, images, price, currency, shop: new URL(url).hostname.replace(/^www\./, '') };
}
