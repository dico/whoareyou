import { describe, expect, it } from 'vitest';
import type { AddressDetail, AddressStay } from '#contracts';
import { placeText, residentsText, stayText } from './addresses.ts';

const stay = (extra: Partial<AddressStay> = {}): AddressStay => ({
  uuid: 'u1',
  first_name: 'Ella',
  last_name: 'Nordby',
  link_id: 1,
  avatar: null,
  label: 'Home',
  moved_in_at: null,
  moved_out_at: null,
  ...extra
});

const address: AddressDetail['address'] = {
  id: 7,
  street: 'Fjordgata 12',
  street2: null,
  postal_code: '7010',
  city: 'Trondheim',
  country: null,
  latitude: null,
  longitude: null
};

describe('stayText', () => {
  it('says since when, until when, or both', () => {
    expect(stayText(stay({ moved_in_at: '2020-03-01' }))).toBe('Siden mars 2020');
    expect(stayText(stay({ moved_out_at: '2019-06-30' }))).toBe('Til juni 2019');
    expect(stayText(stay({ moved_in_at: '2015-03-01', moved_out_at: '2019-06-30' }))).toBe(
      'Mars 2015 – juni 2019'
    );
  });

  it('falls back to a label of their own, but not v1’s «Home»', () => {
    expect(stayText(stay())).toBe('');
    expect(stayText(stay({ label: 'Hytte' }))).toBe('Hytte');
    expect(stayText(stay({ label: 'Hjem' }))).toBe('');
  });
});

describe('address lines', () => {
  it('puts the town and country under the street', () => {
    expect(placeText(address)).toBe('7010 Trondheim');
    expect(placeText({ ...address, street2: 'Leil. H0201', country: 'Norge' })).toBe(
      'Leil. H0201 · 7010 Trondheim · Norge'
    );
  });

  it('counts who lives and lived there', () => {
    const detail = { address, currentResidents: [stay()], previousResidents: [] };
    expect(residentsText(detail)).toBe('1 bor her');
    expect(
      residentsText({ ...detail, currentResidents: [], previousResidents: [stay(), stay()] })
    ).toBe('Ingen bor her nå · 2 bodde her før');
  });
});
