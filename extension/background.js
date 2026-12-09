// «Legg til i WhoareYou»: the toolbar button (or Alt+Shift+W) reads the page in this tab and
// opens WhoareYou next to it, filled in: a person's profile on LinkedIn or Facebook goes to
// «Hent fra profil» (/contacts/import, read by extract-profile.js), and so does a search on a
// phone directory, 1881, Gule Sider, 180 or 1850 (its hits, read by extract-directory.js);
// anything else goes to «Legg til fra nettbutikk» (/gifts/add, read by extract.js). The data goes in the address's
// #fragment, so it never reaches a server log, and it survives the sign-in screen if
// WhoareYou asks for a login first.
//
// The app can also ask for a product itself (bridge.js on WhoareYou's pages): when a shop
// stops the server's «Hent», the page is opened in a tab in the background here, read with
// extractProduct() once it has loaded, and the tab is closed again, also on an error.

import { extractDirectory } from './extract-directory.js';
import { extractProduct } from './extract.js';
import { extractFacebook, extractLinkedIn } from './extract-profile.js';

export const DEFAULT_APP = 'https://whoareyou.krokenlab.no';

// Facebook pages that are not a person's profile: those are read as any other page.
const FACEBOOK_OTHER = new Set(
  (
    'groups events marketplace watch photo photos photo.php gaming reel reels stories story.php ' +
    'messages notifications settings help hashtag search pages bookmarks saved friends memories ' +
    'login share sharer sharer.php permalink.php ads business privacy policies fundraisers live ' +
    'media l.php home.php me find-friends'
  ).split(' ')
);

/** 'linkedin' or 'facebook' when the tab shows a person's profile there, otherwise null. */
export function profileSite(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if ((host === 'linkedin.com' || host.endsWith('.linkedin.com')) && /^\/in\/[^/]+/.test(url.pathname)) {
    return 'linkedin';
  }
  if (/^(www\.|m\.|web\.|mbasic\.)?facebook\.com$/.test(host)) {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'profile.php') return url.searchParams.get('id') ? 'facebook' : null;
    if (parts[0] === 'people' && parts[2]) return 'facebook';
    if (!parts[0] || FACEBOOK_OTHER.has(parts[0].toLowerCase()) || parts[0].includes('.php')) return null;
    return 'facebook';
  }
  return null;
}

/** '1881', 'gulesider', '180' or '1850' when the tab shows that phone directory, else null. */
export function directorySite(address) {
  let host;
  try {
    host = new URL(address).hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  } catch {
    return null;
  }
  return { '1881.no': '1881', 'gulesider.no': 'gulesider', '180.no': '180', '1850.no': '1850' }[host] ?? null;
}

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

async function appBase() {
  const { appUrl } = await chrome.storage.sync.get({ appUrl: DEFAULT_APP });
  return String(appUrl || DEFAULT_APP).replace(/\/+$/, '');
}

/**
 * A person's profile on LinkedIn or Facebook: read what is on the screen (nothing is clicked
 * or opened) and open «Hent fra profil» (/contacts/import) next to it.
 */
async function importProfile(tab, site) {
  let profile = null;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: site === 'linkedin' ? extractLinkedIn : extractFacebook
    });
    profile = res?.result ?? null;
  } catch {
    // The page could not be read: the address and the tab's title still say who it is
  }
  if (!profile) {
    profile = {
      v: 1,
      kind: 'profile',
      source: site,
      url: tab.url ?? '',
      name: (tab.title ?? '').replace(/^\(\d+\+?\)\s*/, '').split(' | ')[0] || null,
      headline: null,
      photo_url: null,
      location: null,
      hometown: null,
      birthday: null,
      jobs: [],
      education: [],
      family: [],
      family_count: null
    };
  }
  await chrome.tabs.create({
    url: `${await appBase()}/contacts/import#p=${encode(profile)}`,
    index: tab.index + 1,
    openerTabId: tab.id
  });
}

/**
 * A search on a phone directory: read the hits on the screen (nothing is clicked or opened)
 * and open «Hent fra profil» with them, to pick the right one.
 */
async function importDirectory(tab, site) {
  let results = null;
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractDirectory });
    results = res?.result ?? null;
  } catch {
    // Not readable: the page says there were no hits it could read
  }
  if (!results) results = { v: 1, kind: 'directory', source: site, url: tab.url ?? '', query: null, hits: [] };
  await chrome.tabs.create({
    url: `${await appBase()}/contacts/import#p=${encode(results)}`,
    index: tab.index + 1,
    openerTabId: tab.id
  });
}

async function addFrom(tab) {
  const site = profileSite(tab.url ?? '');
  if (site) return importProfile(tab, site);
  const directory = directorySite(tab.url ?? '');
  if (directory) return importDirectory(tab, directory);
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
  await chrome.tabs.create({
    url: `${await appBase()}/gifts/add#p=${encode(product)}`,
    index: tab.index + 1,
    openerTabId: tab.id
  });
}

chrome.action.onClicked.addListener((tab) => void addFrom(tab));

// ── Asked by the app (bridge.js) ────────────────────────────────────────────────────────────

/** All of it, the page's own loading included. */
const OVERALL_MS = 20_000;
/** After the page says it has loaded: time for product data that its scripts add late. */
const SETTLE_MS = 3_000;
/** The same, when there is nothing like a product yet: a bot check that lets the browser
 * through takes a few seconds before it loads the real page. */
const SETTLE_WEAK_MS = 8_000;
/** Tries before the page has loaded, for pages whose trackers never finish. */
const EARLY_MS = 6_000;
const POLL_MS = 600;
const AT_ONCE = 3;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function webUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

// The tabs opened here, so one left behind when Chrome stopped the worker midway is closed
// the next time it starts.
const leftovers = chrome.storage.session
  .get({ fetchTabs: [] })
  .then(({ fetchTabs }) => Promise.all(fetchTabs.map((id) => chrome.tabs.remove(id).catch(() => {}))))
  .then(() => chrome.storage.session.set({ fetchTabs: [] }))
  .catch(() => {});
const openTabs = new Set();
const remember = () => chrome.storage.session.set({ fetchTabs: [...openTabs] }).catch(() => {});

/** Product data from the page's own markup ranks over meta tags; a price and a picture count. */
function score(p) {
  if (!p) return -1;
  const source = p.source === 'jsonld' || p.source === 'microdata' ? 4 : p.source === 'meta' ? 2 : 0;
  return source + (p.price ? 2 : 0) + (p.images?.length ? 1 : 0);
}
const complete = (p) => score(p) >= 7;

async function extractIn(tabId) {
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: extractProduct });
    return res?.result ?? null;
  } catch {
    // Between two pages (a redirect, a bot check reloading), or an error page
    return null;
  }
}

/** Reads the tab as it loads; the best reading when it is complete, settled, or time is up. */
async function readTab(tabId) {
  const started = Date.now();
  let loadedAt = 0;
  let best = null;
  while (Date.now() - started < OVERALL_MS) {
    await sleep(POLL_MS);
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw new Error('the tab was closed');
    // A bot check that lets the browser through loads the page again: wait for that one.
    if (tab.status === 'complete') loadedAt ||= Date.now();
    else loadedAt = 0;
    if (!loadedAt && Date.now() - started < EARLY_MS) continue;
    const found = await extractIn(tabId);
    if (score(found) > score(best)) best = found;
    if (complete(best)) break;
    const settle = score(best) >= 2 ? SETTLE_MS : SETTLE_WEAK_MS;
    if (loadedAt && Date.now() - loadedAt >= settle) break;
  }
  if (!best) throw new Error('the page could not be read');
  return best;
}

async function fetchProduct(url, from) {
  await leftovers;
  if (openTabs.size >= AT_ONCE) throw new Error('busy: too many pages at once');
  const tab = await chrome.tabs.create({
    url,
    active: false,
    windowId: from?.windowId,
    index: from ? from.index + 1 : undefined
  });
  openTabs.add(tab.id);
  await remember();
  try {
    // A product video should not start playing in the background
    chrome.tabs.update(tab.id, { muted: true }).catch(() => {});
    return await readTab(tab.id);
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
    openTabs.delete(tab.id);
    await remember();
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only from bridge.js, in a tab of one of WhoareYou's pages
  if (message?.type !== 'fetch-product' || sender.id !== chrome.runtime.id || !sender.tab) return;
  const url = webUrl(message.url);
  if (!url) {
    sendResponse({ error: 'not a web address' });
    return;
  }
  fetchProduct(url, sender.tab).then(
    (product) => sendResponse({ product }),
    (error) => sendResponse({ error: String(error?.message ?? error) })
  );
  return true; // answers later
});

// A new or reloaded extension is not in the WhoareYou tabs already open: put it there, so
// they need no reload.
chrome.runtime.onInstalled.addListener(async () => {
  const matches = chrome.runtime.getManifest().content_scripts?.[0]?.matches ?? [];
  const tabs = await chrome.tabs.query({ url: matches }).catch(() => []);
  for (const tab of tabs) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] })
      .catch(() => {});
  }
});
