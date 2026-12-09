// A shop link read for a product (ProductPicker's «Hent produktet fra lenken», ProductSheet's
// «Hent»): the server reads the page first (GET /api/gifts/products/scrape, og-tags only).
// When the shop stops it, or it misses the name, the picture or the price, the owner's Chrome
// extension reads the page in their own browser instead, if it is there (lib/api/extension.ts):
// it also reads JSON-LD, so it finds more, and the server's findings fill what it lacks. Only
// when both fail does the caller fall back to the name from the address.
import { ApiError } from '#lib/api/client.ts';
import { extensionAvailable, fetchViaExtension } from '#lib/api/extension.ts';
import { scrapeProduct } from '#lib/api/queries/gifts.ts';
import { nameFromUrl, priceOf } from './gifts.ts';

export type ProductReading =
  | {
      ok: true;
      name: string;
      price: number | null;
      /** ISO 4217 when the extension read it (NOK, EUR …). */
      currency: string | null;
      /** The best first; web addresses only, at most 8. */
      images: string[];
      description: string | null;
      via: 'server' | 'extension';
    }
  | {
      ok: false;
      /** blocked: the shop showed a bot check; nodata: nothing on the page, or no answer. */
      why: 'blocked' | 'nodata';
      /** The extension was there and tried too. */
      triedExtension: boolean;
    };

/**
 * Reads `url`. `onExtension` is called when the extension takes over, so the caller can say
 * so («Henter med utvidelsen …»), as it can take a while.
 */
export async function readProduct(url: string, onExtension?: () => void): Promise<ProductReading> {
  let refused = false;
  const page = await scrapeProduct(url).catch((err: unknown) => {
    // An address the server will not visit (the local network): the extension does not either.
    refused = err instanceof ApiError && err.status === 400;
    console.warn('[scrape]', url, err);
    return null;
  });
  const title = page && !page.blocked ? page.title.trim() : '';
  const price = page && !page.blocked ? priceOf(page.price) : null;
  const image = page && !page.blocked && page.image_url ? page.image_url : null;
  const description = page && !page.blocked ? page.description?.trim() || null : null;
  const server = {
    ok: true as const,
    name: title,
    price,
    currency: null,
    images: image ? [image] : [],
    description,
    via: 'server' as const
  };
  if (title && image && price) return server;

  const tryExtension = !refused && extensionAvailable();
  if (tryExtension) {
    onExtension?.();
    const found = await fetchViaExtension(url);
    if (found) {
      return {
        ok: true,
        // Its name, unless it only had the address's (nameFromUrl) and the server found one
        name: title && found.name === nameFromUrl(found.url).slice(0, 300) ? title : found.name,
        price: found.price ?? price,
        currency: found.price !== null ? found.currency : null,
        images: (image && !found.images.includes(image)
          ? [...found.images, image]
          : found.images
        ).slice(0, 8),
        description,
        via: 'extension'
      };
    }
  }
  if (title) return server;
  return { ok: false, why: page?.blocked ? 'blocked' : 'nodata', triedExtension: tryExtension };
}
