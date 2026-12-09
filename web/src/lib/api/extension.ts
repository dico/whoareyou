// The owner's Chrome extension («Legg til i WhoareYou», extension/), asked straight from the
// app: when a shop turns the server away, the extension opens the product's page in a tab in
// the background of the owner's own browser (where the shop lets them in), reads it with
// extractProduct() and closes the tab again. Its content script (extension/bridge.js) marks
// the page (<html data-whoareyou-extension="<version>">) and answers window.postMessage on
// this page only:
//
//   app → { source: 'whoareyou-app', type: 'fetch-product', id, url }
//   ext → { source: 'whoareyou-ext', type: 'product', id, product | error }
//
// Nothing from it is trusted: the product is checked field by field (productFromData), and
// an error is only logged, never shown.
import { createSubscriber } from 'svelte/reactivity';
import { productFromData, type ImportedProduct } from '#lib/domain/product-import.ts';

const APP = 'whoareyou-app';
const EXT = 'whoareyou-ext';

/** The extension's version when it runs on this page, or null. */
export function extensionVersion(): string | null {
  if (typeof document === 'undefined') return null;
  const version = document.documentElement.dataset.whoareyouExtension;
  return version && /^[\d.]{1,20}$/.test(version) ? version : null;
}

export function extensionAvailable(): boolean {
  return extensionVersion() !== null;
}

// The mark is there before the app starts (run_at document_start), but background.js marks
// open tabs again after the extension is updated and reloaded: watch it, so a notice about
// an old version goes away by itself.
const watchMark = createSubscriber((update) => {
  if (typeof document === 'undefined') return;
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-whoareyou-extension']
  });
  return () => observer.disconnect();
});

/** The installed extension's version, reactive (in a component or $derived); null without it. */
export const installedExtension = {
  get version(): string | null {
    watchMark();
    return extensionVersion();
  }
};

/** Structured product data, a picture or a price: a bot check's page has none of them. */
function usable(raw: unknown): ImportedProduct | null {
  const product = productFromData(raw);
  if (!product) return null;
  const { source, name } = raw as Record<string, unknown>;
  const named = typeof name === 'string' && name.trim() !== '';
  const structured = named && (source === 'jsonld' || source === 'microdata' || source === 'meta');
  return structured || product.images.length || product.price !== null ? product : null;
}

let counter = 0;

/**
 * The product on `url`, read by the extension; null when it is not there, gives up (the
 * extension stops after about 20 s), or finds nothing that looks like a product.
 */
export function fetchViaExtension(
  url: string,
  { timeout = 30_000 }: { timeout?: number } = {}
): Promise<ImportedProduct | null> {
  if (!extensionAvailable() || !/^https?:\/\/\S+$/i.test(url.trim())) return Promise.resolve(null);
  // Not crypto.randomUUID(): dev runs on plain http, where it is missing.
  const id = `p${Date.now().toString(36)}-${(counter += 1)}-${Math.random().toString(36).slice(2)}`;
  return new Promise((done) => {
    const timer = setTimeout(() => finish(null, 'no answer in time'), timeout);
    function finish(product: ImportedProduct | null, problem?: string) {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (problem) console.warn(`[extension] ${url}: ${problem}`);
      done(product);
    }
    function onMessage(event: MessageEvent) {
      if (event.source !== window || event.origin !== location.origin) return;
      const data: unknown = event.data;
      if (!data || typeof data !== 'object') return;
      const reply = data as Record<string, unknown>;
      if (reply.source !== EXT || reply.type !== 'product' || reply.id !== id) return;
      if (reply.error) {
        const error = typeof reply.error === 'string' ? reply.error : JSON.stringify(reply.error);
        return finish(null, error.slice(0, 300));
      }
      const product = usable(reply.product);
      finish(product, product ? undefined : 'nothing that looks like a product on the page');
    }
    window.addEventListener('message', onMessage);
    window.postMessage(
      { source: APP, type: 'fetch-product', id, url: url.trim() },
      location.origin
    );
  });
}
