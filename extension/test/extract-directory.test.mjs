// extractDirectory() on search pages modelled on 1881's and Gule Sider's (test/fixtures/*.html,
// written by hand: nothing here was fetched from either site). Each page is served at a
// made-up address on the real host via page.route, so no request leaves the browser.
//
// Run: node --test extension/test/extract-directory.test.mjs   (uses playwright-core from web/node_modules)

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extractDirectory } from '../extract-directory.js';

// background.js sets up its listeners when it loads: enough of chrome.* for that
const listener = { addListener() {} };
globalThis.chrome = {
  action: { onClicked: listener },
  runtime: { onMessage: listener, onInstalled: listener, getManifest: () => ({}) },
  storage: { session: { get: async (d) => d, set: async () => {} }, sync: { get: async (d) => d } },
  tabs: { remove: async () => {} }
};
const { directorySite } = await import('../background.js');

const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { chromium } = require('playwright-core');

let browser;
let page;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  page = await browser.newPage();
});
after(async () => browser?.close());

const fixture = (name) => readFile(new URL(`fixtures/${name}`, import.meta.url), 'utf8');

async function read(url, html) {
  await page.unroute('**/*');
  await page.route('**/*', (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.fulfill({ status: 404, body: '' })
  );
  await page.goto(url);
  return page.evaluate(extractDirectory);
}

test('1881: each person with the address and the number on its button; the footer is not a hit', async () => {
  const r = await read('https://www.1881.no/?query=harald+andresen', await fixture('1881-search.html'));
  assert.equal(r.v, 1);
  assert.equal(r.kind, 'directory');
  assert.equal(r.source, '1881');
  assert.equal(r.query, 'harald andresen');
  assert.deepEqual(r.hits, [
    {
      name: 'Harald Andresen',
      address: { street: 'Trongseterveien 29', postal_code: '7105', city: 'Stadsbygd' },
      phones: ['466 60 279'],
      url: 'https://www.1881.no/person/stadsbygd/harald-andresen_123456/'
    },
    {
      name: 'Harald Andresen',
      address: { street: 'Myrveien 11 D', postal_code: '1397', city: 'Nesøya' },
      phones: ['454 11 380'],
      url: 'https://www.1881.no/person/nesoya/harald-andresen_654321/'
    }
  ]);
});

test('Gule Sider: no headings, a hidden number left out, a hidden hit passed over', async () => {
  const r = await read('https://www.gulesider.no/harald+andresen/personer', await fixture('gulesider-search.html'));
  assert.equal(r.source, 'gulesider');
  assert.equal(r.query, 'harald andresen');
  assert.deepEqual(
    r.hits.map((h) => [h.name, h.address.street, h.address.postal_code, h.phones]),
    [
      ['Harald Andresen', 'Storgata 40', '1440', ['907 73 050']],
      ['Harald Andresen', 'Myrveien 11D', '1397', ['454 11 380']],
      ['Harald Andresen', 'Trongseterveien 29', '7105', []]
    ]
  );
  assert.equal(r.hits[0].url, 'https://www.gulesider.no/harald+andresen/12345/person');
});

test('directorySite: the four directories, and nothing else', () => {
  assert.equal(directorySite('https://www.1881.no/?query=x'), '1881');
  assert.equal(directorySite('https://www.gulesider.no/x/personer'), 'gulesider');
  assert.equal(directorySite('https://www.180.no/search/all?w=x'), '180');
  assert.equal(directorySite('https://1850.no/sok?q=x'), '1850');
  assert.equal(directorySite('https://www.finn.no/'), null);
  assert.equal(directorySite('not a url'), null);
});
