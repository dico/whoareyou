import { describe, expect, it } from 'vitest';
import { groupFamilies, type FamilyMember } from '../../src/domain/groups/families.ts';

const member = (id: number, extra: Partial<FamilyMember> = {}): FamilyMember => ({
  id,
  title: null,
  age: null,
  ...extra
});

describe('groupFamilies', () => {
  // A class: 1 and 2 are children, 10 and 11 are 1's parents (not members), 20 is 2's
  // parent and a member (klassekontakt), 30 is the teacher.
  const parents = [
    { childId: 1, parentId: 10 },
    { childId: 1, parentId: 11 },
    { childId: 2, parentId: 20 }
  ];

  it('shows each child with their parents, and a parent who is a member with their child', () => {
    const result = groupFamilies({
      type: 'class',
      members: [
        member(1, { age: 8 }),
        member(2),
        member(20, { title: 'Klassekontakt', age: 41 }),
        member(30, { title: 'Lærer', age: 50 })
      ],
      parents
    });
    expect(result).toEqual({
      families: [
        { child: 1, parents: [10, 11] },
        { child: 2, parents: [20] }
      ],
      others: [30]
    });
  });

  it('takes a member without parents for a child when young, or when nothing says otherwise', () => {
    const result = groupFamilies({
      type: 'team',
      members: [member(5, { age: 9 }), member(6), member(7, { title: 'Trener' }), member(8, { age: 35 })],
      parents: []
    });
    expect(result?.families).toEqual([
      { child: 5, parents: [] },
      { child: 6, parents: [] }
    ]);
    expect(result?.others).toEqual([7, 8]);
  });

  it('is null for a group that is not about children', () => {
    expect(
      groupFamilies({ type: 'company', members: [member(1), member(2)], parents: [] })
    ).toBeNull();
  });

  it('shows families in any kind of group once a parent is a member too', () => {
    const result = groupFamilies({
      type: 'other',
      members: [member(1), member(20)],
      parents: [{ childId: 1, parentId: 20 }]
    });
    expect(result).toEqual({ families: [{ child: 1, parents: [20] }], others: [] });
  });

  it('keeps three generations in one group: the grandparent is listed with the others', () => {
    const result = groupFamilies({
      type: 'club',
      members: [member(1), member(2, { age: 40 }), member(3, { age: 70 })],
      parents: [
        { childId: 1, parentId: 2 },
        { childId: 2, parentId: 3 }
      ]
    });
    expect(result).toEqual({ families: [{ child: 1, parents: [2] }], others: [3] });
  });

  it('ignores a relationship to oneself and the same parent twice', () => {
    const result = groupFamilies({
      type: 'class',
      members: [member(1)],
      parents: [
        { childId: 1, parentId: 1 },
        { childId: 1, parentId: 10 },
        { childId: 1, parentId: 10 }
      ]
    });
    expect(result?.families).toEqual([{ child: 1, parents: [10] }]);
  });
});
