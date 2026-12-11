// The family view shows siblings' children (nephews and nieces), also when a sibling is
// stored as a sibling too, not only through a parent (11 Dec 2026: Roger's, Monica's and
// Thomas' children were missing, while cousins' children showed).
import { describe, expect, it } from 'vitest';
import type { GraphPerson, GraphRelationship } from '#contracts';
import { familyLinks, indexGraph, layoutTree, selectPeople } from './tree.ts';

const person = (uuid: string): GraphPerson => ({
  uuid,
  first_name: uuid,
  last_name: null,
  avatar: null,
  birth_year: null,
  deceased: false,
  death_year: null
});

let id = 0;
/** b is a's type */
const rel = (a: string, type: string, b: string): GraphRelationship => ({
  id: ++id,
  a,
  b,
  type,
  category: 'family',
  ended: false,
  mine: false
});

const graph = {
  people: ['me', 'dad', 'roger', 'maja', 'thomas', 'mia'].map(person),
  relationships: [
    rel('me', 'parent', 'dad'),
    // Roger: same father, and stored as a sibling as well
    rel('roger', 'parent', 'dad'),
    rel('roger', 'sibling', 'me'),
    rel('maja', 'parent', 'roger'),
    // Thomas: only a sibling (his parents are not in the data)
    rel('thomas', 'sibling', 'me'),
    rel('mia', 'parent', 'thomas')
  ]
};

describe('family view: siblings and their children', () => {
  it('shows the children of every sibling as nephews and nieces', () => {
    const placed = selectPeople(indexGraph(graph), 'me', 'family', 5);
    const at = (uuid: string) => placed.find((p) => p.uuid === uuid);
    expect(at('roger')).toMatchObject({ generation: 0, kin: { kind: 'line', up: 1, down: 1 } });
    expect(at('thomas')).toMatchObject({ generation: 0, kin: { kind: 'line', up: 1, down: 1 } });
    expect(at('maja')).toMatchObject({ generation: 1, kin: { kind: 'line', up: 1, down: 2 } });
    expect(at('mia')).toMatchObject({ generation: 1, kin: { kind: 'line', up: 1, down: 2 } });
  });
});

describe('up and down on their own', () => {
  it('goes up as far as asked and down as far as asked', () => {
    const shown = (up: number, down: number) =>
      selectPeople(indexGraph(graph), 'me', 'family', { up, down }).map((p) => p.uuid);
    expect(shown(1, 0)).toEqual(expect.arrayContaining(['dad', 'roger', 'thomas']));
    expect(shown(1, 0)).not.toContain('maja');
    expect(shown(1, 1)).toContain('maja');
    expect(shown(0, 1)).not.toContain('dad');
  });
});

describe('family lines for one person', () => {
  it('draws the lines up to their parents and down to their children, and no others', () => {
    const layout = layoutTree(graph, 'me', 'family', 5);
    const roger = familyLinks(layout, 'roger');
    expect(roger).toHaveLength(2); // to dad, and to Maja
    expect(roger.every((l) => l.kind === 'family')).toBe(true);
    expect(familyLinks(layout, 'maja')).toHaveLength(1);
    expect(familyLinks(layout, 'nobody')).toEqual([]);
  });

  it('takes the line between two partners along when the children hang from it', () => {
    const couple = {
      people: ['me', 'wife', 'kid'].map(person),
      relationships: [
        rel('me', 'spouse', 'wife'),
        rel('kid', 'parent', 'me'),
        rel('kid', 'parent', 'wife')
      ]
    };
    const layout = layoutTree(couple, 'me', 'family', 2);
    const mine = familyLinks(layout, 'me');
    // down to the child, and the short line between the two cards
    expect(mine).toHaveLength(2);
    expect(mine.some((l) => /^M[\d.]+,[\d.]+ H[\d.]+$/.test(l.d))).toBe(true);
    expect(familyLinks(layout, 'kid')).toHaveLength(2);
  });
});
