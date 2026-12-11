// Opprydding → Relasjoner: rows stored the wrong way round (utils/relationship-direction.js).
// A row (c1, c2, type) means «c2 is c1's type».
import { describe, expect, it } from 'vitest';
import { findReversedRelationships } from '../../src/utils/relationship-direction.js';

type Finding = { reason: string; severity: string; evidence?: number[] };

// People: R (Rune) = 1, Sval = 2, Myrtel = 3, Mica = 4, Hege = 5, X = 6
const R = 1, SVAL = 2, MYRTEL = 3, MICA = 4, HEGE = 5, X = 6;

/** Rows from [c1, c2, type, c1_birth?, c2_birth?], numbered 1, 2, … in order. */
function rows(...list: [number, number, string, number?, number?][]) {
  return list.map(([c1, c2, type, b1, b2], i) => ({
    rel_id: i + 1,
    c1_id: c1,
    c2_id: c2,
    type,
    c1_birth: b1 ?? null,
    c2_birth: b2 ?? null,
    c1_last: 'Haugen',
    c2_last: 'Haugen'
  }));
}

const find = (list: ReturnType<typeof rows>) => findReversedRelationships(list) as Map<number, Finding>;

describe('findReversedRelationships', () => {
  it('never flags a plain fan of children under one parent', () => {
    const found = find(
      rows([SVAL, R, 'parent'], [MYRTEL, R, 'parent'], [MICA, R, 'parent'], [R, HEGE, 'spouse'])
    );
    expect(found.size).toBe(0);
  });

  it('flags a row the rest of the family clearly says is reversed, with the rows that say so', () => {
    const found = find(
      rows(
        [SVAL, R, 'parent'], // 1
        [MICA, R, 'parent'], // 2
        [SVAL, X, 'sibling'], // 3
        [MICA, X, 'sibling'], // 4
        [R, X, 'parent'] // 5: «X is R's parent», but X is Sval's and Mica's sibling
      )
    );
    expect([...found.keys()]).toEqual([5]);
    expect(found.get(5)).toMatchObject({ reason: 'generation', severity: 'medium' });
    // R is Sval's parent, Sval is X's sibling; and X is Mica's sibling too
    expect(found.get(5)?.evidence).toEqual([1, 3, 4]);
  });

  // Rune has three children; Myrtel and Mica are also stored as parents of Hege, Rune's
  // spouse. Left out, the row «Rune is Myrtel's parent» is outvoted 1–0 by «Myrtel is Hege's
  // parent»: flagged, but only 'low' (with the row counted it is one against one, so either
  // may be the wrong one), with the contradicting row as evidence. Sval is not flagged.
  it('flags one against one as low, and says which row pulls the other way', () => {
    const found = find(
      rows(
        [SVAL, R, 'parent'], // 1
        [MYRTEL, R, 'parent'], // 2
        [MICA, R, 'parent'], // 3
        [R, HEGE, 'spouse'], // 4
        [HEGE, MYRTEL, 'parent'], // 5: «Myrtel is Hege's parent»
        [HEGE, MICA, 'parent'] // 6: «Mica is Hege's parent»
      )
    );
    expect(found.has(1)).toBe(false);
    expect(found.get(2)).toMatchObject({ reason: 'generation', severity: 'low' });
    // Myrtel is Hege's parent, Hege is Rune's spouse
    expect(found.get(2)?.evidence?.slice(0, 2)).toEqual([5, 4]);
    expect(found.get(3)).toMatchObject({ reason: 'generation', severity: 'low' });
    expect(found.get(3)?.evidence?.slice(0, 2)).toEqual([6, 4]);
    for (const f of found.values()) expect(f.severity).not.toBe('medium');
  });

  it('does not flag a row when the rest of the family is split on it', () => {
    // Without «Rune is Myrtel's parent», Myrtel is Sval's sibling (below Rune) and Hege's
    // parent (above Rune): a tie, so that row is left alone. «Myrtel is Hege's parent» is
    // outvoted 2–0 at Myrtel, but Hege has only Rune to go by: one against one, so 'low'.
    const found = find(
      rows(
        [SVAL, R, 'parent'], // 1
        [MYRTEL, R, 'parent'], // 2
        [R, HEGE, 'spouse'], // 3
        [SVAL, MYRTEL, 'sibling'], // 4
        [HEGE, MYRTEL, 'parent'] // 5
      )
    );
    expect(found.has(1)).toBe(false);
    expect(found.has(2)).toBe(false);
    expect(found.get(5)).toMatchObject({ reason: 'generation', severity: 'low' });
  });

  it('flags the row that is really wrong once the rest of the family is clear', () => {
    // As above, but Hege is also Sval's parent and has a sister: «Myrtel is Hege's parent»
    // is the odd one out
    const found = find(
      rows(
        [SVAL, R, 'parent'], // 1
        [MYRTEL, R, 'parent'], // 2
        [R, HEGE, 'spouse'], // 3
        [SVAL, MYRTEL, 'sibling'], // 4
        [HEGE, MYRTEL, 'parent'], // 5
        [SVAL, HEGE, 'parent'], // 6
        [HEGE, X, 'sibling'] // 7
      )
    );
    expect([...found.keys()]).toEqual([5]);
    expect(found.get(5)).toMatchObject({ reason: 'generation', severity: 'medium' });
    // Rune is Hege's spouse and Myrtel's parent; Myrtel is Sval's sibling
    expect(found.get(5)?.evidence).toEqual([3, 2, 4]);
  });

  it('keeps the birth-year and pet rules', () => {
    const found = find(
      rows(
        [SVAL, R, 'parent', 1950, 1990], // «R (1990) is Sval's (1950) parent»
        [MYRTEL, R, 'parent', 2010, 1979] // fits
      )
    );
    expect(found.get(1)).toEqual({ reason: 'birth_year', severity: 'high' });
    expect(found.has(2)).toBe(false);

    const pet = findReversedRelationships([
      { rel_id: 9, c1_id: 1, c2_id: 2, type: 'owner', c1_birth: null, c2_birth: null, c1_last: 'Haugen', c2_last: null }
    ]) as Map<number, Finding>;
    expect(pet.get(9)).toEqual({ reason: 'pet', severity: 'medium' });
  });
});
