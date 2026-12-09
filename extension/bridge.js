// On WhoareYou's own pages (manifest.json content_scripts): lets the app ask the extension to
// read a shop's product page when the shop stops the server (web/src/lib/api/extension.ts).
// It marks the page as having the extension (<html data-whoareyou-extension="<version>">),
// and takes window.postMessage requests from this page only:
//
//   app → { source: 'whoareyou-app', type: 'ping' | 'fetch-product', id, url }
//   ext → { source: 'whoareyou-ext', type: 'pong' | 'product', id, product | error }
//
// background.js opens the address in a tab in the background, reads it with extractProduct()
// and closes the tab. A classic script (not a module), as content scripts must be.

(() => {
  const alive = () => {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  };
  // background.js also injects this into open WhoareYou tabs after an update or reload: only
  // one live copy answers. A copy from before the reload has lost the extension: it answers
  // with an error only while no newer copy has taken over the page (data-whoareyou-bridge).
  if (globalThis.__whoareyouBridge?.alive()) return;
  globalThis.__whoareyouBridge = { alive };

  const version = chrome.runtime.getManifest().version;
  const me = Math.random().toString(36).slice(2);
  const mark = () => {
    const root = document.documentElement;
    if (!root) return;
    root.dataset.whoareyouExtension = version;
    root.dataset.whoareyouBridge = me;
  };
  mark();
  if (!document.documentElement) document.addEventListener('DOMContentLoaded', mark, { once: true });

  const webUrl = (value) => {
    if (typeof value !== 'string' || value.length > 2048) return null;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch {
      return null;
    }
  };

  function onMessage(event) {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.source !== 'whoareyou-app') return;
    const id = typeof data.id === 'string' && data.id.length <= 100 ? data.id : null;
    if (!id) return;
    const reply = (message) =>
      window.postMessage({ source: 'whoareyou-ext', id, ...message }, location.origin);
    if (!alive()) {
      if (document.documentElement?.dataset.whoareyouBridge === me) {
        reply({ type: 'product', error: 'the extension was reloaded: reload this page' });
      }
      return;
    }

    if (data.type === 'ping') {
      reply({ type: 'pong', version });
      return;
    }
    if (data.type !== 'fetch-product') return;
    const url = webUrl(data.url);
    if (!url) {
      reply({ type: 'product', error: 'not a web address' });
      return;
    }
    chrome.runtime.sendMessage({ type: 'fetch-product', url }).then(
      (answer) =>
        answer?.product
          ? reply({ type: 'product', product: answer.product })
          : reply({ type: 'product', error: answer?.error || 'no answer from the extension' }),
      (error) => reply({ type: 'product', error: String(error?.message ?? error) })
    );
  }

  window.addEventListener('message', onMessage);
})();
