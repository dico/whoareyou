// Who is close to the signed-in user, and the one line that says how they know
// someone ("Forelder til Sofie · 3B, Lilleby"). This is the only place that
// decides family and following (docs/conventions.md, One place per thing); the timeline, memories
// and notifications ask here instead of checking favourites themselves.
//
// Pure on purpose: queries.ts loads the rows, this works them out, so the rules
// are unit tested without a database (test/unit/closeness.test.ts).
//
// Relationship rows read as in v1: (contact A, related B, type T) means
// "B is A's T", and A is B's inverse(T).

export type Edge = {
  readonly contactId: number;
  readonly relatedId: number;
  readonly type: string;
  readonly inverse: string;
  readonly category: string;
};

/** A current group membership (no end date). */
export type Membership = {
  readonly contactId: number;
  readonly groupId: number;
  readonly title: string | null;
};

export type ClosenessInput = {
  /** The signed-in user's own contact, if they have one. */
  readonly selfId: number | null;
  /** Contacts the caller may see. Edges to anyone else are ignored. */
  readonly visible: ReadonlySet<number>;
  readonly edges: readonly Edge[];
  /** v1's is_favorite, shown as «Følg». */
  readonly favorites: ReadonlySet<number>;
  readonly memberships: readonly Membership[];
  readonly followedGroups: ReadonlySet<number>;
  /** how_we_met, for those who have it. */
  readonly howWeMet: ReadonlyMap<number, string>;
};

/**
 * Family is counted in degrees of kinship, not in stored relationships: a cousin row is one
 * row but four degrees (up, up, down, down). By blood up to BLOOD_DEGREE: parents (1),
 * siblings and grandparents (2), aunts, uncles, nephews and nieces (3), cousins (4).
 */
export const BLOOD_DEGREE = 4;

/**
 * One marriage (or the like) on the way, never two. First: the spouse's family up to
 * IN_LAW_DEGREE (parents, siblings). Last: the partner of a blood relative (the brother's wife,
 * the cousin's husband), and nothing beyond them (2026-12-09, 2026-12-22).
 */
export const IN_LAW_DEGREE = 2;

/** Relationships that join two families; an in-law is one already. */
const MARRIAGE_TYPES: ReadonlySet<string> = new Set([
  'spouse',
  'partner',
  'cohabitant',
  'boyfriend_girlfriend',
  'in-law'
]);

/** Degrees of kinship of one step, by what I am to the other. Other family types: 4. */
const DEGREE: Readonly<Record<string, number>> = {
  parent: 1,
  child: 1,
  stepparent: 1,
  stepchild: 1,
  owner: 1,
  pet: 1,
  grandparent: 2,
  grandchild: 2,
  sibling: 2,
  uncle_aunt: 3,
  nephew_niece: 3,
  cousin: 4
};

/**
 * Steps that end a generation below where they went up from (to my child, nephew, cousin,
 * sibling), and steps that go up a generation on the way. Down and then up again reaches the
 * other parent of someone below me (my nephew's mother may be my brother's wife): that counts
 * as a marriage, so the nephew's mother is family, and her uncle, the nephew's cousins on her
 * side and my cousin's aunts on the other side are not (the owner, 2026-12-21 and 22).
 */
const ENDS_DOWN: ReadonlySet<string> = new Set([
  'parent',
  'grandparent',
  'uncle_aunt',
  'stepparent',
  'owner',
  'sibling',
  'cousin'
]);
const GOES_UP: ReadonlySet<string> = new Set([
  'child',
  'grandchild',
  'nephew_niece',
  'stepchild',
  'pet',
  'sibling',
  'cousin'
]);

/** Where a walk through the family stands: blood only, after the spouse, or at a partner. */
type Walk =
  | { readonly phase: 'blood'; readonly degree: number; readonly down: boolean }
  | { readonly phase: 'spouse'; readonly degree: number; readonly down: boolean }
  | { readonly phase: 'end' };

/** The walk one step further, or null when the other is not family that way. */
function stepFrom(walk: Walk, role: string): Walk | null {
  if (walk.phase === 'end') return null;
  if (MARRIAGE_TYPES.has(role)) {
    if (walk.phase !== 'blood') return null;
    return walk.degree === 0 ? { phase: 'spouse', degree: 0, down: false } : { phase: 'end' };
  }
  const cost = DEGREE[role] ?? 4;
  if (walk.down && GOES_UP.has(role)) {
    // Up again after going down: the other parent of someone below. Only that parent
    // (one step up, nothing sideways) counts, as a partner, and only on a blood walk.
    return walk.phase === 'blood' && cost === 1 ? { phase: 'end' } : null;
  }
  const degree = walk.degree + cost;
  const limit = walk.phase === 'blood' ? BLOOD_DEGREE : IN_LAW_DEGREE;
  if (degree > limit) return null;
  return { phase: walk.phase, degree, down: walk.down || ENDS_DOWN.has(role) };
}

/** Longest how_we_met text used as a context line. */
export const NOTE_MAX = 80;

export type Context =
  /** What they are to you: 'spouse', 'colleague' … */
  | { readonly kind: 'relation'; readonly type: string }
  /** What they are to someone closer: 'parent' of Sofie, maybe in a group you share. */
  | {
      readonly kind: 'via';
      readonly type: string;
      readonly personId: number;
      readonly groupId: number | null;
    }
  /** A group they are in, with their role there. */
  | { readonly kind: 'group'; readonly groupId: number; readonly title: string | null }
  /** The start of how_we_met. */
  | { readonly kind: 'note'; readonly text: string };

export type Closeness = {
  /** Family members and their distance from you (you are 0). */
  readonly family: ReadonlyMap<number, number>;
  /** People you follow, directly or through a group you follow. */
  readonly followed: ReadonlySet<number>;
  /** Family or followed: what «Nære» means. */
  isClose(contactId: number): boolean;
  context(contactId: number): Context | null;
};

type Link = {
  readonly other: number;
  /** What I am to the other person. */
  readonly me: string;
  readonly category: string;
};

const CATEGORY_RANK: Readonly<Record<string, number>> = { family: 0, social: 1, professional: 2 };
const rank = (link: Link) => CATEGORY_RANK[link.category] ?? 3;
const byCategory = (a: Link, b: Link) => rank(a) - rank(b) || a.other - b.other;

export function buildCloseness(input: ClosenessInput): Closeness {
  const { selfId, visible } = input;

  const links = new Map<number, Link[]>();
  const add = (from: number, link: Link) => {
    const list = links.get(from);
    if (list) list.push(link);
    else links.set(from, [link]);
  };
  for (const e of input.edges) {
    if (e.contactId === e.relatedId) continue;
    if (!visible.has(e.contactId) || !visible.has(e.relatedId)) continue;
    // B is A's type, so A is B's inverse.
    add(e.relatedId, { other: e.contactId, me: e.type, category: e.category });
    add(e.contactId, { other: e.relatedId, me: e.inverse, category: e.category });
  }
  for (const list of links.values()) list.sort(byCategory);

  const family = new Map<number, number>();
  if (selfId !== null && visible.has(selfId)) {
    // Every way out from you, step by step (stepFrom decides how far each may go); the value
    // is the fewest steps. The same person on the same kind of walk is walked once.
    family.set(selfId, 0);
    const key = (id: number, w: Walk) => (w.phase === 'end' ? `${id}|end` : `${id}|${w.phase}|${w.degree}|${w.down}`);
    const start: Walk = { phase: 'blood', degree: 0, down: false };
    const seen = new Set([key(selfId, start)]);
    let frontier: { id: number; walk: Walk }[] = [{ id: selfId, walk: start }];
    for (let hops = 1; frontier.length; hops++) {
      const next: typeof frontier = [];
      for (const { id, walk } of frontier) {
        for (const link of links.get(id) ?? []) {
          if (link.category !== 'family') continue;
          const further = stepFrom(walk, link.me);
          if (!further || seen.has(key(link.other, further))) continue;
          seen.add(key(link.other, further));
          if (!family.has(link.other)) family.set(link.other, hops);
          next.push({ id: link.other, walk: further });
        }
      }
      frontier = next;
    }
  }

  const groupsOf = new Map<number, Membership[]>();
  const membersOf = new Map<number, number[]>();
  for (const m of input.memberships) {
    if (!visible.has(m.contactId)) continue;
    groupsOf.set(m.contactId, [...(groupsOf.get(m.contactId) ?? []), m]);
    membersOf.set(m.groupId, [...(membersOf.get(m.groupId) ?? []), m.contactId]);
  }

  const followed = new Set<number>();
  for (const id of input.favorites) if (visible.has(id)) followed.add(id);
  for (const groupId of input.followedGroups) {
    for (const id of membersOf.get(groupId) ?? []) followed.add(id);
  }

  /** A group worth naming next to someone: one you follow or where your family is. */
  const familiarGroup = (contactId: number): number | null => {
    for (const m of groupsOf.get(contactId) ?? []) {
      if (input.followedGroups.has(m.groupId)) return m.groupId;
      const others = membersOf.get(m.groupId) ?? [];
      if (others.some((id) => id !== contactId && family.has(id))) return m.groupId;
    }
    return null;
  };

  const via = (link: Link): Context => ({
    kind: 'via',
    type: link.me,
    personId: link.other,
    groupId: family.has(link.other) ? null : familiarGroup(link.other)
  });

  const context = (id: number): Context | null => {
    if (id === selfId || !visible.has(id)) return null;
    const mine = links.get(id) ?? [];

    const toSelf = mine.find((l) => l.other === selfId);
    if (toSelf) return { kind: 'relation', type: toSelf.me };

    const toFamily = mine
      .filter((l) => family.has(l.other))
      .sort((a, b) => (family.get(a.other) ?? 0) - (family.get(b.other) ?? 0) || byCategory(a, b));
    if (toFamily[0]) return via(toFamily[0]);

    const toFollowed = mine.find((l) => followed.has(l.other));
    if (toFollowed) return via(toFollowed);

    const groups = groupsOf.get(id) ?? [];
    const group = groups.find((m) => input.followedGroups.has(m.groupId)) ?? groups[0];
    if (group) return { kind: 'group', groupId: group.groupId, title: group.title };

    if (mine[0]) return via(mine[0]);

    const note = input.howWeMet.get(id);
    if (note) return { kind: 'note', text: firstLine(note) };
    return null;
  };

  return {
    family,
    followed,
    isClose: (id) => family.has(id) || followed.has(id),
    context
  };
}

/** The first line of a text, cut at a word near NOTE_MAX characters. */
export function firstLine(text: string): string {
  const line = text.trim().split(/\r?\n/, 1)[0]?.trim() ?? '';
  if (line.length <= NOTE_MAX) return line;
  const cut = line.slice(0, NOTE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > NOTE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}
