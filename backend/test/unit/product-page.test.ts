// A shop's product page → name, picture and price: utils/product-page.js. The cases are
// the family's own shops, cut down to what matters.
import { describe, expect, it } from 'vitest';
import { readProductPage } from '../../src/utils/product-page.js';

const page = (head: string, body = '') => `<html><head>${head}</head><body>${body}</body></html>`;
const ld = (data: unknown, type = 'application/ld+json') =>
  `<script type="${type}">${JSON.stringify(data)}</script>`;
const url = 'https://www.shop.no/p/1';

describe('readProductPage', () => {
  it('reads og: tags by property= or name= (teknikkdeler.no)', () => {
    const p = readProductPage(
      page(
        '<meta name="og:title" content="Skrutrekker"><meta name="og:image" content="https://cdn/s.png">' +
          '<meta content="299,00" property="product:price:amount">'
      ),
      { url }
    );
    expect(p).toMatchObject({ title: 'Skrutrekker', image_url: 'https://cdn/s.png', price: 299 });
    expect(p.blocked).toBeUndefined();
  });

  it('takes JSON-LD when the tags are missing: Product in @graph, priceSpecification (netonnet)', () => {
    const p = readProductPage(
      page(
        '<title>x</title>' +
          ld({
            '@graph': [
              { '@type': 'WebSite' },
              {
                '@type': 'Product',
                name: 'Tastatur',
                image: ['https://cdn/t.jpg'],
                offers: { '@type': 'Offer', priceSpecification: [{ price: 769 }] }
              }
            ]
          })
      ),
      { url }
    );
    expect(p).toMatchObject({ title: 'Tastatur', image_url: 'https://cdn/t.jpg', price: 769 });
  });

  it('reads a ProductGroup by its first variant (xxl), and an encoded script type (tilbords)', () => {
    const group = {
      '@type': 'ProductGroup',
      name: 'Hjelm',
      hasVariant: [{ '@type': 'Product', image: 'https://cdn/h.jpg', offers: { price: '499' } }]
    };
    expect(readProductPage(page(ld(group)), { url })).toMatchObject({
      title: 'Hjelm',
      image_url: 'https://cdn/h.jpg',
      price: 499
    });
    const encoded = ld({ '@type': 'Product', name: 'Kokkesett', offers: { price: 3599 } }, 'application/ld&#x2B;json');
    expect(readProductPage(page(encoded), { url }).price).toBe(3599);
  });

  it('falls back to microdata itemprop="price" (elektroimportoren)', () => {
    const p = readProductPage(page('<meta property="og:title" content="Shelly 1"><meta itemprop="price" content="118.00">'), {
      url
    });
    expect(p.price).toBe(118);
  });

  it('marks an error status, a rate limit and a bot check as blocked, with no name', () => {
    expect(readProductPage(page('<title>Too many requests</title>'), { url, status: 429 })).toMatchObject({
      title: '',
      blocked: true
    });
    expect(readProductPage(page('<title>403 - Forbidden: Access is denied.</title>'), { url, status: 200 }).blocked).toBe(
      true
    );
    expect(readProductPage(page('<title>Client Challenge</title>'), { url }).blocked).toBe(true);
    expect(readProductPage(page('<title>Vent</title>', '<p>Just a moment…</p>'), { url }).blocked).toBe(true);
  });

  it('does not take a product page with reCAPTCHA for a bot check (power.no)', () => {
    const p = readProductPage(
      page(
        '<meta property="og:title" content="Garmin Venu 4"><script src="https://www.google.com/recaptcha/api.js"></script>',
        '<footer>Beskyttet av reCAPTCHA</footer>'
      ),
      { url }
    );
    expect(p).toMatchObject({ title: 'Garmin Venu 4' });
    expect(p.blocked).toBeUndefined();
  });
});
