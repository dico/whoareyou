import { describe, expect, it } from 'vitest';
import type { DirectoryPerson, RelationshipGraph } from '#contracts';
import { nameMatch, nameWords, tiesTo } from './people-search.ts';

const person = (uuid: string, groups: string[] = []) =>
  ({ uuid, groups }) as unknown as DirectoryPerson;

const rel = (a: string, b: string, category = 'family', ended = false) => ({
  id: 0,
  a,
  b,
  type: 'x',
  category,
  ended,
  mine: false
});

describe('nameMatch', () => {
  it('each word typed starts a name; the first name first', () => {
    expect(nameMatch('Tor Magne', ['Blix'], nameWords('tor b'))).toBe(0);
    expect(nameMatch('Marianne', ['Blix'], nameWords('blix'))).toBe(1);
    expect(nameMatch('Tor Erik', ['Berg'], nameWords('tor b'))).toBe(0);
    expect(nameMatch('Tor Erik', ['Berg'], nameWords('tor x'))).toBeNull();
    expect(nameMatch('Kamil Robert', ['Szulc'], nameWords('rob'))).toBe(1);
  });
});

describe('tiesTo', () => {
  const graph = {
    self_uuid: null,
    people: [],
    relationships: [
      rel('marianne', 'tor-magne'),
      rel('tor-magne', 'ola'),
      rel('marianne', 'ex', 'family', true),
      rel('marianne', 'kollega', 'work')
    ]
  } as RelationshipGraph;
  const people = [
    person('teo', ['klasse']),
    person('tor-erik-bd', ['klasse']),
    person('tor-erik-b')
  ];

  it('a relationship is 0, two family steps or a shared group 1, nothing else', () => {
    const ties = tiesTo(['marianne', 'teo'], graph, people);
    expect(ties.get('tor-magne')).toBe(0);
    expect(ties.get('kollega')).toBe(0);
    expect(ties.get('ola')).toBe(1);
    expect(ties.get('tor-erik-bd')).toBe(1);
    expect(ties.has('tor-erik-b')).toBe(false);
    expect(ties.has('ex')).toBe(false);
    expect(ties.has('marianne')).toBe(false);
  });
});
