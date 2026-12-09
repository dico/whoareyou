// The whole extension in Chromium, asked for a product the way WhoareYou asks
// (web/src/lib/api/extension.ts → bridge.js → background.js): the shop's page opens in a tab
// in the background, is read, and the tab is closed again. A small server on this machine
// plays both: WhoareYou at http://localhost:<port> (where bridge.js runs) and the shop at
// http://127.0.0.1:<port>. Not context.route: it does not reach the tabs the extension opens.
//
// Run: node --test extension/test/bridge.test.mjs   (uses playwright-core from web/node_modules)
// Needs Playwright's own Chromium (`channel: 'chromium'`): branded Chrome no longer loads
// unpacked extensions from the command line. The Playwright image has it
// (mcr.microsoft.com/playwright, as scripts/isolated-test.sh uses).

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { chromium } = require('playwright-core');

const extension = fileURLToPath(new URL('..', import.meta.url));
let APP;
let SHOP_AT;
let server;
let context;
let profile;
let app;

const doc = (head, body = '') =>
  `<!doctype html><html><head><meta charset="utf-8">${head}</head><body>${body}</body></html>`;
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

const SHOP = {
  // Product data in the page from the start
  '/ryobi': doc(
    '<title>Ryobi lanterne | Obs BYGG</title>' +
      ld({
        '@type': 'Product',
        name: 'Ryobi ONE+ lanterne',
        image: ['/img/lanterne-1.jpg', '/img/lanterne-2.jpg'],
        offers: { price: '499.00', priceCurrency: 'NOK' }
      })
  ),
  // Product data added by the page's scripts a second after it has loaded
  '/late': doc(
    '<title>Laster …</title>',
    `<script>
       setTimeout(() => {
         const s = document.createElement('script');
         s.type = 'application/ld+json';
         s.textContent = ${JSON.stringify(
           JSON.stringify({
             '@type': 'Product',
             name: 'Logitech G316',
             image: 'https://media.shop.example/g316.jpg',
             offers: { price: 1290, priceCurrency: 'NOK' }
           })
         )};
         document.head.append(s);
       }, 1000);
     </script>`
  ),
  // A bot check that never lets anyone through
  '/blocked': doc('<title>Just a moment...</title>', '<p>Checking your browser</p>')
};

before(async () => {
  server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    const host = req.headers.host ?? '';
    const body = host.startsWith('localhost')
      ? doc('<title>WhoareYou</title>')
      : host.startsWith('127.0.0.1')
        ? SHOP[pathname]
        : null;
    res.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    res.end(body ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  APP = `http://localhost:${port}`;
  SHOP_AT = `http://127.0.0.1:${port}`;
  profile = await mkdtemp(join(tmpdir(), 'way-ext-'));
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
  });
  if (!context.serviceWorkers().length) await context.waitForEvent('serviceworker');
  app = context.pages()[0] ?? (await context.newPage());
  await app.goto(`${APP}/gifts/events/jul`);
  await app.waitForFunction(() => document.documentElement.dataset.whoareyouExtension);
});

after(async () => {
  await context?.close();
  server?.close();
  if (profile) await rm(profile, { recursive: true, force: true });
});

/** What lib/api/extension.ts does: post the request, wait for the answer with the same id. */
function ask(url, id = `t${Math.random()}`) {
  return app.evaluate(
    ({ url, id }) =>
      new Promise((resolve) => {
        addEventListener('message', function on(event) {
          if (event.source !== window || event.data?.source !== 'whoareyou-ext') return;
          if (event.data.id !== id) return;
          removeEventListener('message', on);
          resolve(event.data);
        });
        postMessage({ source: 'whoareyou-app', type: 'fetch-product', id, url }, location.origin);
      }),
    { url, id }
  );
}

test('the page is marked with the version, and a ping is answered', async () => {
  const version = await app.evaluate(() => document.documentElement.dataset.whoareyouExtension);
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const pong = await app.evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener('message', (e) => e.data?.type === 'pong' && resolve(e.data));
        postMessage({ source: 'whoareyou-app', type: 'ping', id: 'p1' }, location.origin);
      })
  );
  assert.equal(pong.version, version);
});

test('a product is read in a tab in the background, and the tab is closed', async () => {
  const opened = [];
  context.on('page', (p) => opened.push(p));
  const answer = await ask(`${SHOP_AT}/ryobi?utm_source=x`);
  assert.equal(answer.type, 'product');
  assert.equal(answer.error, undefined);
  assert.equal(answer.product.name, 'Ryobi ONE+ lanterne');
  assert.equal(answer.product.price, 499);
  assert.equal(answer.product.currency, 'NOK');
  assert.equal(answer.product.url, `${SHOP_AT}/ryobi`);
  assert.deepEqual(answer.product.images, [
    `${SHOP_AT}/img/lanterne-1.jpg`,
    `${SHOP_AT}/img/lanterne-2.jpg`
  ]);
  assert.equal(opened.length, 1);
  assert.ok(opened[0].isClosed(), 'the background tab is closed');
  assert.deepEqual(context.pages(), [app]);
});

test('product data the page adds late is waited for', async () => {
  const answer = await ask(`${SHOP_AT}/late`);
  assert.equal(answer.product?.source, 'jsonld');
  assert.equal(answer.product.name, 'Logitech G316');
  assert.equal(answer.product.price, 1290);
  assert.deepEqual(context.pages(), [app]);
});

test('a bot check gives no product (the app drops it), and its tab is closed too', async () => {
  const answer = await ask(`${SHOP_AT}/blocked`);
  assert.equal(answer.product?.source, 'page');
  assert.equal(answer.product.price, null);
  assert.deepEqual(answer.product.images, []);
  assert.deepEqual(context.pages(), [app]);
});

test('only web addresses, and only from the page itself', async () => {
  const answer = await ask('javascript:alert(1)');
  assert.equal(answer.error, 'not a web address');
  // From another origin (a frame): no answer at all
  const quiet = await app.evaluate(
    () =>
      new Promise((resolve) => {
        // about:srcdoc has the page's origin, but is another window
        const frame = document.createElement('iframe');
        frame.srcdoc = `<script>parent.postMessage({ source: 'whoareyou-app', type: 'fetch-product', id: 'x', url: 'https://shop.example/ryobi' }, '*')</script>`;
        addEventListener('message', (e) => e.data?.id === 'x' && e.data.source === 'whoareyou-ext' && resolve('answered'));
        document.body.append(frame);
        setTimeout(() => resolve('quiet'), 1500);
      })
  );
  assert.equal(quiet, 'quiet');
  assert.deepEqual(context.pages(), [app]);
});
