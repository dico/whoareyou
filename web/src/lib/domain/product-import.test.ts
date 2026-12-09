import { describe, expect, it } from 'vitest';
import { nameFromUrl } from './gifts.ts';
import { productFromHash } from './product-import.ts';

/** What the extension does (extension/background.js): JSON → UTF-8 → base64url. */
function hashOf(data: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return '#p=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const base = {
  v: 1,
  kind: 'product',
  url: 'https://www.elkjop.no/product/gaming/logitech-g316/1109235',
  name: 'Logitech G G316 X 98 gamingtastatur (hvit) – særpris',
  image_url: 'https://media.elkjop.no/g316.jpg',
  images: ['https://media.elkjop.no/g316.jpg', 'https://media.elkjop.no/g316-2.jpg'],
  price: 1290,
  currency: 'nok',
  shop: 'elkjop.no',
  source: 'jsonld'
};

describe('productFromHash', () => {
  it('reads what the extension sends, Norwegian letters and all', () => {
    expect(productFromHash(hashOf(base))).toEqual({
      url: 'https://www.elkjop.no/product/gaming/logitech-g316/1109235',
      name: 'Logitech G G316 X 98 gamingtastatur (hvit) – særpris',
      images: ['https://media.elkjop.no/g316.jpg', 'https://media.elkjop.no/g316-2.jpg'],
      price: 1290,
      currency: 'NOK',
      shop: 'elkjop.no'
    });
  });

  it('is null without a product, or with one it cannot read', () => {
    expect(productFromHash('')).toBeNull();
    expect(productFromHash('#')).toBeNull();
    expect(productFromHash('#p=')).toBeNull();
    expect(productFromHash('#p=not-base64-json')).toBeNull();
    expect(productFromHash(hashOf({ ...base, v: 2 }))).toBeNull();
    expect(productFromHash(hashOf({ ...base, kind: 'person' }))).toBeNull();
    expect(productFromHash(hashOf([1, 2]))).toBeNull();
  });

  it('only takes a web address as the link', () => {
    expect(productFromHash(hashOf({ ...base, url: 'javascript:alert(1)' }))).toBeNull();
    expect(productFromHash(hashOf({ ...base, url: 'chrome://settings' }))).toBeNull();
    expect(productFromHash(hashOf({ ...base, url: 42 }))).toBeNull();
  });

  it('drops pictures that are not web addresses, and repeats, and keeps 8 at most', () => {
    const images = Array.from({ length: 12 }, (_, i) => `https://cdn.example/${i}.jpg`);
    const p = productFromHash(
      hashOf({
        ...base,
        image_url: 'data:image/png;base64,AAAA',
        images: ['javascript:x', ...images, images[0]]
      })
    );
    expect(p?.images).toEqual(images.slice(0, 8));
  });

  it('names it from the address when the page had no name', () => {
    const fromAddress = nameFromUrl(base.url);
    expect(fromAddress).toMatch(/logitech/i);
    expect(productFromHash(hashOf({ ...base, name: '   ' }))?.name).toBe(fromAddress);
    expect(productFromHash(hashOf({ ...base, name: null }))?.name).toBe(fromAddress);
  });

  it('leaves out a price or currency that makes no sense', () => {
    const odd = productFromHash(hashOf({ ...base, price: '1290', currency: 'kroner' }));
    expect(odd?.price).toBeNull();
    expect(odd?.currency).toBeNull();
    expect(productFromHash(hashOf({ ...base, price: -5 }))?.price).toBeNull();
    expect(productFromHash(hashOf({ ...base, price: 99.999 }))?.price).toBe(100);
  });
});
