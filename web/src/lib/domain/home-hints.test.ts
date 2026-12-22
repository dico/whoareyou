import { describe, expect, it } from 'vitest';
import type { FamilyHome } from '#contracts';
import { homeHints, sameAddressHints } from './home-hints.ts';

const at = (address_id: number, street: string) => ({
  address_id,
  street,
  postal_code: '7194',
  city: 'Brandsfjord'
});
const f = (uuid: string, type: string, address: FamilyHome['address']): FamilyHome => ({
  uuid,
  first_name: uuid,
  type,
  address
});

describe('homeHints', () => {
  it('offers the parents’ address, once, to someone with none', () => {
    const home = at(1, 'Hofstadbakken 50');
    const hints = homeHints([f('Siv', 'parent', home), f('Kjetil', 'parent', home)], false);
    expect(hints.join).toEqual([
      { address_id: 1, line: 'Hofstadbakken 50, 7194 Brandsfjord', names: 'Siv og Kjetil' }
    ]);
    expect(hints.moveIn).toEqual([]);
  });

  it('puts the parents before a partner, and offers at most two', () => {
    const hints = homeHints(
      [
        f('Kid', 'child', at(3, 'C')),
        f('Ola', 'partner', at(2, 'B')),
        f('Mor', 'parent', at(1, 'A'))
      ],
      false
    );
    expect(hints.join.map((h) => h.names)).toEqual(['Mor', 'Ola']);
  });

  it('offers the partner and children without an address to someone with one', () => {
    const hints = homeHints(
      [
        f('Amalie', 'child', null),
        f('Amalie', 'stepchild', null),
        f('Mor', 'parent', null),
        f('Kjetil', 'spouse', at(1, 'A'))
      ],
      true
    );
    expect(hints).toEqual({ join: [], moveIn: [{ uuid: 'Amalie', first_name: 'Amalie' }] });
  });
});

describe('sameAddressHints', () => {
  it('puts a girlfriend before the parents, and leaves out where the person lives', () => {
    const hints = sameAddressHints(
      [
        f('Mor', 'parent', at(1, 'A')),
        f('Siri', 'boyfriend_girlfriend', at(2, 'B')),
        f('Kid', 'child', at(3, 'C'))
      ],
      [3]
    );
    expect(hints.map((h) => h.names)).toEqual(['Siri', 'Mor']);
  });
});
