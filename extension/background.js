// «Legg til i WhoareYou»: the toolbar button (or Alt+Shift+W) reads the product on the page
// in this tab and opens WhoareYou's «Legg til fra nettbutikk» (/gifts/add) next to it, filled
// in. The data goes in the address's #fragment, so it never reaches a server log, and it
// survives the sign-in screen if WhoareYou asks for a login first.

import { extractProduct } from './extract.js';

export const DEFAULT_APP = 'https://whoareyou.krokenlab.no';

/** JSON → base64url (UTF-8 safe), for the #p= fragment. */
function encode(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function addFrom(tab) {
  let product = null;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractProduct
    });
    product = res?.result ?? null;
  } catch {
    // chrome:// pages, the Web Store, a PDF: only the address and the tab's title
  }
  if (!product) {
    product = {
      v: 1,
      kind: 'product',
      url: tab.url ?? '',
      name: tab.title ?? null,
      image_url: null,
      images: [],
      price: null,
      currency: null,
      shop: hostOf(tab.url ?? ''),
      source: 'tab'
    };
  }
  const { appUrl } = await chrome.storage.sync.get({ appUrl: DEFAULT_APP });
  const base = String(appUrl || DEFAULT_APP).replace(/\/+$/, '');
  await chrome.tabs.create({
    url: `${base}/gifts/add#p=${encode(product)}`,
    index: tab.index + 1,
    openerTabId: tab.id
  });
}

chrome.action.onClicked.addListener((tab) => void addFrom(tab));
