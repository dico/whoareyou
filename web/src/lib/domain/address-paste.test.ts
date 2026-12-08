import { describe, expect, it } from 'vitest';
import { parseAddress } from './address-paste.ts';

describe('parseAddress', () => {
  it('splits a one-line address', () => {
    expect(parseAddress('Karl Johans vei 49, 7100 Rissa')).toEqual({
      street: 'Karl Johans vei 49',
      postal_code: '7100',
      city: 'Rissa'
    });
    expect(parseAddress('Karl Johans vei 49 7100 Rissa')).toEqual({
      street: 'Karl Johans vei 49',
      postal_code: '7100',
      city: 'Rissa'
    });
  });

  it('reads lines and drops the country', () => {
    expect(parseAddress('Fjordgata 12\nLeil. H0201\n7010 Trondheim\nNorge')).toEqual({
      street: 'Fjordgata 12, Leil. H0201',
      postal_code: '7010',
      city: 'Trondheim'
    });
    expect(parseAddress('Storgatan 3, 41104 Göteborg, Sverige')?.city).toBe('Göteborg');
  });

  it('leaves a street alone', () => {
    expect(parseAddress('Fjordgata 12')).toBeNull();
    expect(parseAddress('Fjordgata 12, Trondheim')).toBeNull();
    expect(parseAddress('')).toBeNull();
  });
});
