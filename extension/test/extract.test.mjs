// extractProduct() on shop-like pages, in Chromium. page.evaluate sends the function's source
// to the page the same way chrome.scripting.executeScript({ func }) does, so this also proves
// it is self-contained. Each page is served at a made-up https address via page.route.
//
// Run: node --test extension/test/extract.test.mjs   (uses playwright-core from web/node_modules)
// Set CHROME_PATH to a Chrome/Chromium binary if Playwright's own browser is not installed.

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { extractProduct } from '../extract.js';

const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { chromium } = require('playwright-core');

let browser;
let page;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  page = await browser.newPage();
});
after(async () => browser?.close());

async function extract(url, html) {
  await page.unroute('**/*');
  await page.route('**/*', (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.fulfill({ status: 404, body: '' })
  );
  await page.goto(url);
  return page.evaluate(extractProduct);
}

const doc = (head, body = '') =>
  `<!doctype html><html><head><meta charset="utf-8">${head}</head><body>${body}</body></html>`;
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

test('JSON-LD Product: name, all images, price and currency; trackers dropped, variant kept', async () => {
  const p = await extract(
    'https://www.obsbygg.no/ryobi-lanterne/123?utm_source=fb&gclid=x&v=2#reviews',
    doc(
      '<title>Ryobi lanterne | Obs BYGG</title><meta property="og:site_name" content="Obs BYGG">' +
        ld({
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: 'Ryobi ONE+ RLL18-0 lanterne u/batteri',
          image: ['/img/lanterne-1.jpg', 'https://cdn.obsbygg.no/lanterne-2.jpg', '/img/favicon.png'],
          offers: { '@type': 'Offer', price: '499.00', priceCurrency: 'NOK' }
        })
    )
  );
  assert.equal(p.v, 1);
  assert.equal(p.kind, 'product');
  assert.equal(p.source, 'jsonld');
  assert.equal(p.name, 'Ryobi ONE+ RLL18-0 lanterne u/batteri');
  assert.equal(p.url, 'https://www.obsbygg.no/ryobi-lanterne/123?v=2');
  assert.deepEqual(p.images, ['https://www.obsbygg.no/img/lanterne-1.jpg', 'https://cdn.obsbygg.no/lanterne-2.jpg']);
  assert.equal(p.image_url, p.images[0]);
  assert.equal(p.price, 499);
  assert.equal(p.currency, 'NOK');
  assert.equal(p.shop, 'obsbygg.no');
});

test('JSON-LD @graph with a ProductGroup: price and image from the first variant', async () => {
  const p = await extract(
    'https://www.elkjop.no/product/gaming/logitech-g316/1109235',
    doc(
      ld({
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'BreadcrumbList', itemListElement: [] },
          {
            '@type': 'ProductGroup',
            name: 'Logitech G G316 X 98 gamingtastatur',
            hasVariant: [
              {
                '@type': 'Product',
                name: 'Logitech G G316 X 98 gamingtastatur (hvit)',
                image: { '@type': 'ImageObject', url: 'https://media.elkjop.no/g316-white.jpg' },
                offers: [{ '@type': 'Offer', priceSpecification: { price: 1290, priceCurrency: 'nok' } }]
              }
            ]
          }
        ]
      })
    )
  );
  assert.equal(p.source, 'jsonld');
  assert.equal(p.name, 'Logitech G G316 X 98 gamingtastatur');
  assert.equal(p.image_url, 'https://media.elkjop.no/g316-white.jpg');
  assert.equal(p.price, 1290);
  assert.equal(p.currency, 'NOK');
});

test('broken JSON-LD is skipped, microdata is used', async () => {
  const p = await extract(
    'https://butikk.example/vare/42',
    doc(
      '<script type="application/ld+json">{ not json</script>',
      `<div itemscope itemtype="https://schema.org/Product">
         <h1 itemprop="name">  Bilderamme   30x40 eik </h1>
         <img itemprop="image" src="/bilder/ramme.jpg">
         <span itemprop="offers" itemscope itemtype="https://schema.org/Offer">
           <meta itemprop="priceCurrency" content="NOK">
           <span itemprop="price" content="689.00">kr 689,-</span>
         </span>
       </div>`
    )
  );
  assert.equal(p.source, 'microdata');
  assert.equal(p.name, 'Bilderamme 30x40 eik');
  assert.equal(p.image_url, 'https://butikk.example/bilder/ramme.jpg');
  assert.equal(p.price, 689);
  assert.equal(p.currency, 'NOK');
});

test('meta tags only: og:title without the shop name, relative og:image, Norwegian price', async () => {
  const p = await extract(
    'https://www.multicom.no/logitech-g316-x-98-white/cat-p/c/p1001',
    doc(
      `<meta property="og:site_name" content="Multicom">
       <meta property="og:title" content="Logitech G316 X 98 White – Multicom">
       <meta property="og:image" content="/media/g316.jpg">
       <meta property="product:price:amount" content="1 299,-">
       <meta property="product:price:currency" content="NOK">`
    )
  );
  assert.equal(p.source, 'meta');
  assert.equal(p.name, 'Logitech G316 X 98 White');
  assert.equal(p.image_url, 'https://www.multicom.no/media/g316.jpg');
  assert.equal(p.price, 1299);
  assert.equal(p.currency, 'NOK');
});

test('nothing structured: <h1> and the largest picture of at least 200 px', async () => {
  const p = await extract(
    'https://liten-butikk.example/produkt',
    doc(
      '<title>Liten butikk</title>',
      `<img src="/logo.png" width="120" height="40">
       <h1>Strikket lue</h1>
       <img src="/lue-liten.jpg" width="250" height="250">
       <img src="/lue-stor.jpg" width="600" height="600">`
    )
  );
  assert.equal(p.source, 'page');
  assert.equal(p.name, 'Strikket lue');
  assert.equal(p.image_url, 'https://liten-butikk.example/lue-stor.jpg');
  assert.equal(p.price, null);
  assert.equal(p.currency, null);
});

test('prices as shops write them', async () => {
  const cases = [
    ['1 299,-', 1299],
    ['kr 1.299,50', 1299.5],
    ['1,299.00', 1299],
    ['1299.00', 1299],
    ['1.299', 1299],
    ['12,5', 12.5],
    ['99,90 kr', 99.9],
    ['Gratis', null],
    ['0', null]
  ];
  for (const [text, want] of cases) {
    const p = await extract(
      'https://pris.example/p',
      doc(`<meta property="og:title" content="Vare"><meta property="product:price:amount" content="${text}">`)
    );
    assert.equal(p.price, want, `«${text}»`);
  }
});

test('the shop after a bar or dash goes, by domain too; other tails stay', async () => {
  const polo = await extract(
    'https://www.kidsbrandstore.no/us-polo-assn-dhm-pique-polo',
    doc('<meta property="og:title" content="U.S. Polo Assn. DHM Pique Polo Blå til Gutt | Kids Brand Store">')
  );
  assert.equal(polo.name, 'U.S. Polo Assn. DHM Pique Polo Blå til Gutt');
  const elkjop = await extract('https://www.elkjop.no/p/1', doc('<title>Steam gavekort - Elkjøp</title>'));
  assert.equal(elkjop.name, 'Steam gavekort');
  const colour = await extract('https://www.elkjop.no/p/2', doc('<title>Logitech G316 - hvit</title>'));
  assert.equal(colour.name, 'Logitech G316 - hvit');
});
