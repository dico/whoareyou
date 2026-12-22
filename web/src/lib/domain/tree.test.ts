import { describe, expect, it } from 'vitest';
import type { GraphPerson, GraphRelationship } from '#contracts';
import {
  NODE_W,
  NO_FILTER,
  closestFamily,
  filterCount,
  filterGraph,
  indexGraph,
  kinWord,
  layoutAround,
  layoutTree,
  lineageLinks,
  proposedLink,
  selectPeople,
  treeParams
} from './tree.ts';

const names = [
  'jonas',
  'per',
  'line',
  'leif',
  'aud',
  'tor',
  'kari',
  'ella',
  'ingrid',
  'emma',
  'sara',
  'ola'
];

const people: GraphPerson[] = names.map((uuid) => ({
  uuid,
  first_name: uuid[0].toUpperCase() + uuid.slice(1),
  last_name: null,
  avatar: null,
  birth_year: null,
  deceased: false,
  death_year: null
}));

let id = 0;
/** b is a's type */
const rel = (a: string, type: string, b: string): GraphRelationship => ({
  id: ++id,
  a,
  b,
  type,
  category: type === 'friend' ? 'social' : 'family',
  ended: false,
  mine: false
});

const relationships = [
  rel('jonas', 'parent', 'per'),
  rel('jonas', 'parent', 'line'),
  rel('ingrid', 'parent', 'per'),
  rel('ingrid', 'parent', 'line'),
  rel('per', 'parent', 'leif'),
  rel('per', 'parent', 'aud'),
  rel('kari', 'parent', 'leif'),
  rel('kari', 'parent', 'aud'),
  rel('ella', 'parent', 'kari'),
  rel('line', 'parent', 'tor'),
  rel('per', 'spouse', 'line'),
  rel('leif', 'spouse', 'aud'),
  rel('emma', 'parent', 'jonas'),
  rel('jonas', 'spouse', 'sara'),
  rel('jonas', 'friend', 'ola')
];
const graph = { people, relationships };

function shown(view: Parameters<typeof selectPeople>[2], generations = 3) {
  return selectPeople(indexGraph(graph), 'jonas', view, generations);
}

describe('selectPeople', () => {
  it('family: ancestors, aunts, cousins, siblings, children and partners, and what they are to the middle', () => {
    const placed = shown('family');
    const word = (uuid: string) => kinWord(placed.find((p) => p.uuid === uuid)?.kin ?? null);
    expect(placed.map((p) => p.uuid).sort()).toEqual(names.filter((n) => n !== 'ola').sort());
    expect(word('per')).toEqual({ key: 'type', type: 'parent' });
    expect(word('leif')).toEqual({ key: 'type', type: 'grandparent' });
    expect(word('kari')).toEqual({ key: 'type', type: 'uncle_aunt' });
    expect(word('ella')).toEqual({ key: 'type', type: 'cousin' });
    expect(word('ingrid')).toEqual({ key: 'type', type: 'sibling' });
    expect(word('emma')).toEqual({ key: 'type', type: 'child' });
    expect(word('sara')).toEqual({ key: 'partnerOf', of: 'jonas' });
    const gen = Object.fromEntries(placed.map((p) => [p.uuid, p.generation]));
    expect(gen).toMatchObject({ jonas: 0, per: -1, leif: -2, kari: -1, ella: 0, emma: 1, sara: 0 });
  });

  it('stops at the number of generations', () => {
    const uuids = shown('family', 1).map((p) => p.uuid);
    expect(uuids).toContain('per');
    expect(uuids).not.toContain('leif');
    expect(uuids).not.toContain('kari');
  });

  it('ancestors: the direct line up only', () => {
    expect(
      shown('ancestors')
        .map((p) => p.uuid)
        .sort()
    ).toEqual(['aud', 'jonas', 'leif', 'line', 'per', 'tor'].sort());
  });

  it('descendants: the direct line down, with partners', () => {
    expect(
      shown('descendants')
        .map((p) => p.uuid)
        .sort()
    ).toEqual(['emma', 'jonas', 'sara']);
  });

  it('network: every kind of relationship, step by step', () => {
    const placed = shown('network', 1);
    expect(placed.map((p) => p.uuid).sort()).toEqual(
      ['emma', 'jonas', 'line', 'ola', 'per', 'sara'].sort()
    );
    expect(placed.find((p) => p.uuid === 'ola')?.kin).toEqual({
      kind: 'related',
      of: 'jonas',
      type: 'friend',
      inverse: false
    });
    // Emma's row says Jonas is her parent, so from Jonas it is the other way round.
    expect(placed.find((p) => p.uuid === 'emma')?.kin).toMatchObject({
      type: 'parent',
      inverse: true
    });
  });
});

describe('layoutTree', () => {
  const layout = layoutTree(graph, 'jonas', 'family', 3);
  const at = (key: string) => layout.nodes.find((n) => n.key === key)!;

  it('adds a placeholder where parents are missing, below the top row', () => {
    const missing = layout.nodes.filter((n) => !n.person).map((n) => n.missingParentsOf?.uuid);
    expect(missing.sort()).toEqual(['aud', 'leif', 'line', 'tor'].sort());
    const two = layoutTree(graph, 'jonas', 'family', 2).nodes.filter((n) => !n.person);
    expect(two.map((n) => n.missingParentsOf?.uuid)).toEqual(['line']);
  });

  it('puts partners side by side, parents above their children, and nobody on top of anyone', () => {
    expect(at('per').y).toBe(at('line').y);
    expect(Math.abs(at('per').x - at('line').x)).toBe(NODE_W + 12);
    expect(at('per').y).toBeLessThan(at('jonas').y);
    expect(at('leif').y).toBeLessThan(at('per').y);

    const rows = new Map<number, number[]>();
    for (const n of layout.nodes) rows.set(n.y, [...(rows.get(n.y) ?? []), n.x]);
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(NODE_W);
    }
  });

  it('centres parents over their children', () => {
    const parents = (at('per').x + at('line').x) / 2;
    const kids = (at('jonas').x + at('ingrid').x) / 2;
    // Jonas' partner stands beside him, so allow for half a node.
    expect(Math.abs(parents - kids)).toBeLessThanOrEqual(NODE_W);
  });

  it('draws a line from between two parents down to their children', () => {
    expect(layout.links.filter((l) => l.kind === 'partner').length).toBeGreaterThanOrEqual(3);
    expect(layout.links.some((l) => l.kind === 'child')).toBe(true);
    expect(layout.links.some((l) => l.kind === 'ghost')).toBe(true);
  });

  it('traces the drawn lines from someone to the middle', () => {
    // Leif (grandparent) → Per → Jonas: two steps down.
    expect(lineageLinks(layout, 'leif', 'jonas')).toHaveLength(2);
    // Kari (aunt) → Leif → Per → Jonas: up one, down two.
    expect(lineageLinks(layout, 'kari', 'jonas')).toHaveLength(3);
    expect(lineageLinks(layout, 'leif', 'jonas').every((l) => l.kind === 'lineage')).toBe(true);
    // A partner is not linked by a parent line.
    expect(lineageLinks(layout, 'sara', 'jonas')).toEqual([]);
    expect(lineageLinks(layout, 'jonas', 'jonas')).toEqual([]);
  });

  it('is empty for someone who is not in the graph', () => {
    expect(layoutTree(graph, 'nobody', 'family', 3).nodes).toEqual([]);
  });
});

describe('layoutAround', () => {
  // «Ella is Jonas' cousin», via Per and Kari (Per's sister): both families, not the network.
  const around = layoutAround(graph, ['ella', 'kari', 'per', 'jonas'], {
    from: 'ella',
    to: 'jonas',
    type: 'cousin'
  });
  const at = (key: string) => around.nodes.find((n) => n.key === key)!;

  it('shows the people and their nearest family, in rows by generation', () => {
    expect(around.nodes.map((n) => n.key).sort()).toEqual(
      ['aud', 'ella', 'ingrid', 'jonas', 'kari', 'leif', 'line', 'per', 'sara', 'emma'].sort()
    );
    expect(at('leif').y).toBeLessThan(at('kari').y);
    expect(at('kari').y).toBe(at('per').y);
    expect(at('ella').y).toBe(at('jonas').y);
    expect(at('emma').y).toBeGreaterThan(at('jonas').y);
  });

  it('draws the link «Ja» would add between the two, and the line that relates them today', () => {
    expect(proposedLink(around, 'ella', 'jonas')?.kind).toBe('proposed');
    expect(proposedLink(around, 'ella', 'nobody')).toBeNull();
    // Ella → Kari → Leif → Per → Jonas
    expect(lineageLinks(around, 'ella', 'jonas')).toHaveLength(4);
  });

  it('puts a bracket over siblings with no parent drawn in common', () => {
    const siblings = layoutAround(
      { people, relationships: [rel('ola', 'sibling', 'sara'), rel('emma', 'parent', 'sara')] },
      ['ola', 'sara', 'emma']
    );
    expect(siblings.links.filter((l) => l.kind === 'sibling')).toHaveLength(1);
    const y = (key: string) => siblings.nodes.find((n) => n.key === key)!.y;
    expect(y('ola')).toBe(y('sara'));
    expect(y('emma')).toBeGreaterThan(y('sara'));
  });
});

describe('closestFamily', () => {
  it('is the person, parents, grandparents, siblings, partners and children, nobody further', () => {
    const index = indexGraph(graph);
    expect(closestFamily(index, 'jonas')).toEqual(
      expect.arrayContaining([
        'jonas',
        'per',
        'line',
        'leif',
        'aud',
        'tor',
        'ingrid',
        'sara',
        'emma'
      ])
    );
    expect(closestFamily(index, 'jonas')[0]).toBe('jonas');
    // Not an aunt, a cousin or a friend
    expect(closestFamily(index, 'jonas')).not.toContain('kari');
    expect(closestFamily(index, 'jonas')).not.toContain('ella');
    expect(closestFamily(index, 'jonas')).not.toContain('ola');
    expect(closestFamily(index, 'nobody')).toEqual([]);
  });

  it('takes a grandparent stored as such', () => {
    const index = indexGraph({ people, relationships: [rel('ella', 'grandparent', 'leif')] });
    expect(closestFamily(index, 'ella')).toEqual(['ella', 'leif']);
  });
});

describe('filterGraph', () => {
  const withDead = {
    people: people.map((p) =>
      p.uuid === 'leif' || p.uuid === 'jonas' ? { ...p, deceased: true } : p
    ),
    relationships
  };

  it('leaves out the dead, but never the person in the middle', () => {
    const shownNow = filterGraph(withDead, { deceased: false, hiddenCategories: [] }, 'jonas');
    const uuids = shownNow.people.map((p) => p.uuid);
    expect(uuids).toContain('jonas');
    expect(uuids).not.toContain('leif');
    expect(shownNow.relationships.some((r) => r.a === 'leif' || r.b === 'leif')).toBe(false);
  });

  it('leaves out kinds of relationship, and counts what it hides', () => {
    const filter = { deceased: true, hiddenCategories: ['social'] };
    expect(filterGraph(graph, filter, 'jonas').relationships.some((r) => r.type === 'friend')).toBe(
      false
    );
    expect(filterCount(filter)).toBe(1);
    expect(filterGraph(graph, NO_FILTER, 'jonas')).toBe(graph);
  });
});

describe('treeParams', () => {
  it('reads the view and the number of generations, and falls back to the defaults', () => {
    expect(treeParams(new URLSearchParams('view=ancestors&gen=5'))).toEqual({
      view: 'ancestors',
      up: 5,
      down: 5
    });
    expect(treeParams(new URLSearchParams('view=odd&gen=99'))).toEqual({
      view: 'family',
      up: 3,
      down: 3
    });
    // Up and down on their own; gen is the fallback for the one not given
    expect(treeParams(new URLSearchParams('up=4&down=1'))).toMatchObject({ up: 4, down: 1 });
    expect(treeParams(new URLSearchParams('gen=2&up=5'))).toMatchObject({ up: 5, down: 2 });
    // 0 up: the middle on top (the page makes it 1 in the views that need one)
    expect(treeParams(new URLSearchParams('up=0&down=2'))).toMatchObject({ up: 0, down: 2 });
  });
});
