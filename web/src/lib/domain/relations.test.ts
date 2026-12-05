import { describe, expect, it } from 'vitest';
import type { RelationshipType } from '#contracts';
import { QUICK, changeFor, choiceOf, choiceOptions, rowFor, splitName } from './relations.ts';

const types: RelationshipType[] = [
  { id: 1, name: 'parent', inverse_name: 'child', category: 'family' },
  { id: 3, name: 'sibling', inverse_name: 'sibling', category: 'family' },
  { id: 9, name: 'colleague', inverse_name: 'colleague', category: 'professional' }
];

describe('relations', () => {
  it('stores «Kari is Ella’s parent» and «Mia is Ella’s child» the right way round', () => {
    expect(rowFor('ella', 'kari', QUICK.parent)).toEqual({
      contact: 'ella',
      related: 'kari',
      type: 'parent'
    });
    expect(rowFor('ella', 'mia', QUICK.child)).toEqual({
      contact: 'mia',
      related: 'ella',
      type: 'parent'
    });
    expect(rowFor('ella', 'jakob', QUICK.sibling)).toEqual({
      contact: 'ella',
      related: 'jakob',
      type: 'sibling'
    });
  });

  it('reads a stored row from either end', () => {
    const row = { a: 'ella', b: 'kari', type: 'parent' };
    expect(choiceOf(row, 'ella', types)).toEqual({ type: 'parent', inverse: false });
    expect(choiceOf(row, 'kari', types)).toEqual({ type: 'parent', inverse: true });
    expect(choiceOf({ a: 'ella', b: 'jakob', type: 'sibling' }, 'jakob', types)).toEqual({
      type: 'sibling',
      inverse: false
    });
  });

  it('turns a row around only when the direction changes', () => {
    const row = { a: 'ella', b: 'kari', type: 'parent' };
    // From Kari: Ella is her child, as it is.
    expect(changeFor(row, 'kari', QUICK.child, types)).toEqual({ type: 'parent', swap: false });
    // From Ella: Kari is her child after all (it was entered the wrong way).
    expect(changeFor(row, 'ella', QUICK.child, types)).toEqual({ type: 'parent', swap: true });
    expect(changeFor(row, 'ella', { type: 'colleague', inverse: false }, types)).toEqual({
      type: 'colleague',
      swap: false
    });
  });

  it('offers family first, and the other end of one-way kinds', () => {
    const options = choiceOptions(types);
    expect(options.map((o) => o.value)).toEqual([
      'parent:inverse',
      'parent',
      'sibling',
      'colleague'
    ]);
    expect(options[0]?.label).toBe('Barn');
  });

  it('splits a typed name into first and last name', () => {
    expect(splitName(' Kari Anne Nordby ')).toEqual({
      first_name: 'Kari Anne',
      last_name: 'Nordby'
    });
    expect(splitName('Kari')).toEqual({ first_name: 'Kari', last_name: null });
  });
});
