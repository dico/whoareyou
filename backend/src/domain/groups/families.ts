// Which members of a group are children and who their parents are, so a school class or
// a team reads as families: «Sofie, with Marte and Thomas» (draft 07). Most people in the
// app are parents of the children's classmates; this is where you find out who is whose.
//
// Pure on purpose: queries.ts loads the rows, this works them out, so the rule is unit
// tested without a database (test/unit/families.test.ts).

/** `parentId` is a parent (or step-parent) of `childId`. */
export type ParentEdge = { readonly childId: number; readonly parentId: number };

/** A current member: their role in the group and their age, when known. */
export type FamilyMember = {
  readonly id: number;
  readonly title: string | null;
  readonly age: number | null;
};

export type FamiliesInput = {
  readonly type: string;
  /** The group's «Vis familier» (companies.show_families): null or missing follows the type. */
  readonly show?: boolean | null;
  /** Current members the caller may see, in the order they are shown. */
  readonly members: readonly FamilyMember[];
  /** Parent relationships between people the caller may see. */
  readonly parents: readonly ParentEdge[];
};

export type Families = {
  /** One per child, with their parents (members or not). */
  readonly families: readonly { readonly child: number; readonly parents: readonly number[] }[];
  /** Members who are neither a child nor the parent of one here (a teacher, a coach). */
  readonly others: readonly number[];
};

/** Kinds of group that are about children. Others show families only when parents are members too. */
export const FAMILY_TYPES: readonly string[] = ['class', 'school', 'team', 'club'];

/** From this age, a member with no parents here is not taken for a child. */
export const ADULT_AGE = 18;

/** The relationship types that make someone a parent in a family card. */
export const PARENT_TYPES: readonly string[] = ['parent', 'stepparent'];

/**
 * Families in the group, or null when it is not about children: a workplace, a club for
 * grown-ups. A member is shown under their child when the child is a member too; a member
 * without children here is a child when they have parents, are under ADULT_AGE, or (age
 * unknown) have no role such as «Trener».
 *
 * The group's own setting (`show`) decides when it has one. Without one, a class or a team
 * shows families; a workplace does not, even when parents and children both work there
 * (colleagues); other kinds do once a parent is a member too.
 */
export function groupFamilies(input: FamiliesInput): Families | null {
  if (input.show === false) return null;
  const memberIds = new Set(input.members.map((m) => m.id));

  const parentsOf = new Map<number, number[]>();
  for (const { childId, parentId } of input.parents) {
    if (childId === parentId) continue;
    const list = parentsOf.get(childId) ?? [];
    if (!list.includes(parentId)) list.push(parentId);
    parentsOf.set(childId, list);
  }

  /** Members with a child who is a member: they are shown with that child. */
  const childrenHere = new Map<number, number[]>();
  for (const m of input.members) {
    for (const p of parentsOf.get(m.id) ?? []) {
      if (memberIds.has(p)) childrenHere.set(p, [...(childrenHere.get(p) ?? []), m.id]);
    }
  }

  if (input.show !== true) {
    if (input.type === 'company') return null;
    if (!FAMILY_TYPES.includes(input.type) && childrenHere.size === 0) return null;
  }

  const families: { child: number; parents: number[] }[] = [];
  const others: number[] = [];
  const carded = new Set<number>();
  for (const m of input.members) {
    if (childrenHere.has(m.id)) continue;
    const parents = parentsOf.get(m.id) ?? [];
    const child = parents.length > 0 || (m.age !== null ? m.age < ADULT_AGE : m.title === null);
    if (child) {
      families.push({ child: m.id, parents });
      carded.add(m.id);
    } else {
      others.push(m.id);
    }
  }
  // A parent whose children here are not on a card (three generations in one club, say)
  // would otherwise be missing.
  for (const m of input.members) {
    const kids = childrenHere.get(m.id);
    if (kids && !kids.some((k) => carded.has(k))) others.push(m.id);
  }
  return { families, others };
}
