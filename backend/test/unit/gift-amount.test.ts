import { describe, expect, it } from 'vitest';
import { splitAmount } from '../../src/domain/gifts/amount.ts';

describe('splitAmount', () => {
  it('reads an amount at the end of a gift title', () => {
    expect(splitAmount('Penger 1000')).toEqual({ name: 'Penger', price: 1000, kr: false });
    expect(splitAmount(' Gavekort kino 500 kr ')).toEqual({ name: 'Gavekort kino', price: 500, kr: true });
    expect(splitAmount('Penger 1 500')).toEqual({ name: 'Penger', price: 1500, kr: false });
    expect(splitAmount('Penger 2.000 KR')).toEqual({ name: 'Penger', price: 2000, kr: true });
  });

  it('leaves a title without an amount at the end', () => {
    expect(splitAmount('Penger')).toBeNull();
    expect(splitAmount('1000')).toBeNull();
    expect(splitAmount('Lego 42100 Bil')).toBeNull();
  });
});
