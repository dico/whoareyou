import { describe, expect, it } from 'vitest';
import {
  buildCloseness,
  firstLine,
  NOTE_MAX,
  type ClosenessInput,
  type Edge
} from '../../src/domain/contacts/closeness.ts';

// Rows read as in v1: (A, B, type) = "B is A's type".
const TYPES: Record<string, [inverse: string, category: string]> = {
  parent: ['child', 'family'],
  spouse: ['spouse', 'family'],
  sibling: ['sibling', 'family'],
  cousin: ['cousin', 'family'],
  uncle_aunt: ['nephew_niece', 'family'],
  friend: ['friend', 'social'],
  neighbor: ['neighbor', 'social'],
  colleague: ['colleague', 'professional']
};

function edge(contactId: number, type: string, relatedId: number): Edge {
  const [inverse, category] = TYPES[type]!;
  return { contactId, relatedId, type, inverse, category };
}

// 1 me, 2 my spouse, 3 spouse's parent, 4 our child, 5 a parent in the child's class,
// 6 their child (in the class), 7 a colleague, 8 a neighbour's daughter, 9 the neighbour,
// 10 a stranger with a note, 11 a sensitive person nobody may see here,
// 12 spouse's parent's sibling's child's child (4 family hops away).
const people = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];

function input(overrides: Partial<ClosenessInput> = {}): ClosenessInput {
  return {
    selfId: 1,
    visible: new Set(people),
    edges: [
      edge(1, 'spouse', 2), //            2 is 1's spouse
      edge(2, 'parent', 3), //            3 is 2's parent
      edge(4, 'parent', 1), //            1 is 4's parent → 4 is 1's child
      edge(6, 'parent', 5), //            5 is 6's parent
      edge(1, 'colleague', 7),
      edge(8, 'parent', 9), //            9 is 8's parent
      edge(3, 'sibling', 13),
      edge(13, 'parent', 14),
      edge(12, 'parent', 14),
      edge(1, 'friend', 11) //            11 is hidden
    ],
    favorites: new Set([9]),
    memberships: [
      { contactId: 4, groupId: 100, title: null }, // our child in class 100
      { contactId: 6, groupId: 100, title: null },
      { contactId: 7, groupId: 200, title: 'Prosjektleder' }
    ],
    followedGroups: new Set(),
    howWeMet: new Map([[10, 'Møttes på ferja til Bergen.\nHan hadde glemt billetten.']]),
    ...overrides
  };
}

describe('closeness', () => {
  it('counts family through family relationships, up to the hop limit', () => {
    const c = buildCloseness(input({ visible: new Set([...people, 13, 14]) }));
    expect([...c.family.entries()].sort((a, b) => a[0] - b[0])).toEqual([
      [1, 0],
      [2, 1],
      [3, 2],
      [4, 1]
    ]);
    // 13 is three steps away through the spouse, 14 and 12 further; the colleague is not family.
    expect(c.family.has(13)).toBe(false);
    expect(c.family.has(14)).toBe(false);
    expect(c.family.has(7)).toBe(false);
  });

  it('goes three steps by blood but two through a marriage', () => {
    // 15 my sibling, 16 their spouse, 17 the spouse's parent, 18 the sibling's child,
    // 19 that child's child.
    const c = buildCloseness(
      input({
        visible: new Set([...people, 15, 16, 17, 18, 19]),
        edges: [
          ...input().edges,
          edge(1, 'sibling', 15),
          edge(15, 'spouse', 16),
          edge(16, 'parent', 17),
          edge(18, 'parent', 15),
          edge(19, 'parent', 18)
        ]
      })
    );
    expect(c.family.get(16)).toBe(2);
    expect(c.family.has(17)).toBe(false);
    expect(c.family.get(19)).toBe(3);
  });

  it("down a generation and up again is through a marriage: the nephew's mother, not her uncle", () => {
    // 20 my nephew, 21 his mother (my brother's wife), 22 her uncle, 23 my aunt.
    const c = buildCloseness(
      input({
        visible: new Set([...people, 20, 21, 22, 23]),
        edges: [
          ...input().edges,
          edge(20, 'uncle_aunt', 1), // 1 is 20's uncle
          edge(20, 'parent', 21),
          edge(21, 'uncle_aunt', 22),
          edge(1, 'uncle_aunt', 23)
        ]
      })
    );
    expect(c.family.get(20)).toBe(1);
    expect(c.family.get(21)).toBe(2);
    expect(c.family.has(22)).toBe(false);
    // Up first is by blood: my aunt
    expect(c.family.get(23)).toBe(1);
  });

  it("counts degrees, not rows: a cousin is family, the cousin's aunt on the other side is not", () => {
    // 30 my cousin, 31 the cousin's aunt (their mother's sister), 32 the cousin's wife,
    // 33 my nephew, 34 the nephew's cousin on his mother's side.
    const c = buildCloseness(
      input({
        visible: new Set([...people, 30, 31, 32, 33, 34]),
        edges: [
          ...input().edges,
          edge(1, 'cousin', 30),
          edge(30, 'uncle_aunt', 31),
          edge(30, 'spouse', 32),
          edge(33, 'uncle_aunt', 1),
          edge(33, 'cousin', 34)
        ]
      })
    );
    expect(c.family.get(30)).toBe(1);
    expect(c.family.has(31)).toBe(false);
    expect(c.family.get(32)).toBe(2);
    expect(c.family.get(33)).toBe(1);
    expect(c.family.has(34)).toBe(false);
  });

  it('has no family without an own contact', () => {
    const c = buildCloseness(input({ selfId: null }));
    expect(c.family.size).toBe(0);
    expect(c.context(2)).toEqual({ kind: 'via', type: 'spouse', personId: 1, groupId: null });
  });

  it('follows favourites and members of followed groups', () => {
    const c = buildCloseness(input({ followedGroups: new Set([200]) }));
    expect([...c.followed].sort()).toEqual([7, 9]);
    expect(c.isClose(9)).toBe(true);
    expect(c.isClose(3)).toBe(true);
    expect(c.isClose(5)).toBe(false);
  });

  it('says what someone is to you when you are related', () => {
    const c = buildCloseness(input());
    expect(c.context(2)).toEqual({ kind: 'relation', type: 'spouse' });
    expect(c.context(4)).toEqual({ kind: 'relation', type: 'child' });
    expect(c.context(7)).toEqual({ kind: 'relation', type: 'colleague' });
    expect(c.context(1)).toBeNull();
  });

  it('otherwise says what they are to the closest family member', () => {
    const c = buildCloseness(input());
    expect(c.context(3)).toEqual({ kind: 'via', type: 'parent', personId: 2, groupId: null });
  });

  it('names a group your family is in next to the person in between', () => {
    // 5 is the parent of 6, who is in our child's class.
    const c = buildCloseness(input());
    expect(c.context(5)).toEqual({ kind: 'via', type: 'parent', personId: 6, groupId: 100 });
  });

  it('uses someone you follow when there is no family link', () => {
    const c = buildCloseness(input());
    expect(c.context(8)).toEqual({ kind: 'via', type: 'child', personId: 9, groupId: null });
  });

  it('falls back to a group, then to how you met', () => {
    const c = buildCloseness(input({ edges: [] }));
    expect(c.context(7)).toEqual({ kind: 'group', groupId: 200, title: 'Prosjektleder' });
    expect(c.context(10)).toEqual({ kind: 'note', text: 'Møttes på ferja til Bergen.' });
    expect(c.context(9)).toBeNull();
  });

  it('never uses people the caller may not see', () => {
    const c = buildCloseness(input());
    expect(c.context(11)).toBeNull();
    // Without 11 visible, me–11 is not a link at all.
    const withHidden = buildCloseness(input({ visible: new Set([...people, 11]) }));
    expect(withHidden.context(11)).toEqual({ kind: 'relation', type: 'friend' });
  });
});

describe('firstLine', () => {
  it('keeps short first lines and cuts long ones at a word', () => {
    expect(firstLine('  Kort.  \nMer')).toBe('Kort.');
    const long = 'Vi møttes på et kurs i Trondheim, og etterpå gikk hele gruppa ut og spiste pizza sammen';
    const cut = firstLine(long);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(NOTE_MAX + 1);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
  });
});
