// A product's name from a shop's page title: utils/shop-title.js.
import { describe, expect, it } from 'vitest';
import { productNameFromTitle } from '../../src/utils/shop-title.js';

describe('productNameFromTitle', () => {
  it('drops the shop after a bar or dash, by its og:site_name or its domain', () => {
    expect(
      productNameFromTitle('U.S. Polo Assn. DHM Pique Polo Blå til Gutt | Kids Brand Store', {
        url: 'https://www.kidsbrandstore.no/us-polo-pique'
      })
    ).toBe('U.S. Polo Assn. DHM Pique Polo Blå til Gutt');
    expect(
      productNameFromTitle('Ryobi ONE+ lanterne – Obs BYGG', { siteName: 'Obs BYGG', url: 'https://www.obsbygg.no/x' })
    ).toBe('Ryobi ONE+ lanterne');
    expect(productNameFromTitle('Steam gavekort - Elkjøp', { url: 'https://www.elkjop.no/p/1' })).toBe(
      'Steam gavekort'
    );
    expect(productNameFromTitle('Logitech G316 | Multicom.no', { url: 'https://www.multicom.no/p' })).toBe(
      'Logitech G316'
    );
  });

  it('keeps what is not the shop', () => {
    expect(productNameFromTitle('Logitech G316 - hvit', { url: 'https://www.elkjop.no/p' })).toBe(
      'Logitech G316 - hvit'
    );
    expect(productNameFromTitle('Snowboardjakke | Barn | Kids Brand Store', { url: 'https://kidsbrandstore.no/' })).toBe(
      'Snowboardjakke | Barn'
    );
    expect(productNameFromTitle('Kids Brand Store', { url: 'https://kidsbrandstore.no/' })).toBe('Kids Brand Store');
    expect(productNameFromTitle('  Alpine   Helmet  ', {})).toBe('Alpine Helmet');
  });
});
