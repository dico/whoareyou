import { describe, expect, it } from 'vitest';
import { compare, similarFirstNames } from '../../src/domain/contacts/duplicates.ts';

describe('similar first names', () => {
  it('is a short form by whole words, either way round', () => {
    expect(similarFirstNames('jon', 'jonathan')).toBe(true);
    expect(similarFirstNames('jonathan', 'jon')).toBe(true);
    expect(similarFirstNames('kari', 'kari n.')).toBe(true);
    expect(similarFirstNames('torine', 'idunn torine')).toBe(true);
  });

  it('is not letters inside another word: a father and his daughter (11 Dec 2026)', () => {
    expect(similarFirstNames('kenneth', 'idunn torine kennethsdatter')).toBe(false);
    expect(similarFirstNames('ann', 'joann')).toBe(false);
  });

  it('a father and daughter with the same phone and e-mail are not the same person', () => {
    const phone = [
      { type: 'phone' as const, value: '+47 912 34 567' },
      { type: 'email' as const, value: 'kenneth@example.no' }
    ];
    const none = { birth_year: null, birth_month: null, birth_day: null };
    const result = compare(
      { first_name: 'Idunn Torine Kennethsdatter', last_name: 'Bjørkli', ...none },
      { first_name: 'Kenneth', last_name: 'Bjørkli', ...none },
      phone,
      phone
    );
    expect(result.score).toBe(0);
  });
});

describe('similar full names', () => {
  const none = { birth_year: null, birth_month: null, birth_day: null };
  it('are whole words, not letters inside a word: «Silja» is not «Siljan Vemunstad Andresen»', () => {
    expect(
      compare({ first_name: 'Silja', last_name: null, ...none }, { first_name: 'Siljan Vemunstad', last_name: 'Andresen', ...none })
        .score
    ).toBe(0);
    expect(
      compare({ first_name: 'Geir Trang', last_name: 'Olsen', ...none }, { first_name: 'Geir', last_name: 'Trang', ...none })
        .reasons
    ).toContain('similar_full_name');
  });
});
