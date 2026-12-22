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

/** How far through family relationships someone still counts as family. */
export const FAMILY_HOPS = 3;

/**
 * How far when the way goes through a marriage or the like: the spouse's parents and siblings
 * and the brother's wife count, the wife's sister's husband and her aunts do not (2026-12-09).
 */
export const IN_LAW_HOPS = 2;

/** Relationships that join two families; an in-law is one already. */
const MARRIAGE_TYPES: ReadonlySet<string> = new Set([
  'spouse',
  'partner',
  'cohabitant',
  'boyfriend_girlfriend',
  'in-law'
]);

/**
 * What I am to the other when the step goes down a generation (to my child, grandchild,
 * nephew) or up one (to my parent, grandparent, aunt). Down and then up again reaches the
 * other parent of someone below me (my nephew's mother may be my brother's wife), so from
 * there the walk counts as through a marriage: the nephew's mother is family, her uncle is
 * not (the owner, 2026-12-21).
 */
const DOWN_ROLES: ReadonlySet<string> = new Set(['parent', 'grandparent', 'uncle_aunt', 'stepparent']);
const UP_ROLES: ReadonlySet<string> = new Set(['child', 'grandchild', 'nephew_niece', 'stepchild']);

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
    // Walked twice over: by blood alone (up to FAMILY_HOPS), and through a marriage (up to
    // IN_LAW_HOPS). Someone reached both ways keeps the shorter distance.
    family.set(selfId, 0);
    const seen = { blood: new Set([selfId]), inLaw: new Set<number>() };
    let frontier: { id: number; inLaw: boolean; down: boolean }[] = [{ id: selfId, inLaw: false, down: false }];
    for (let hops = 1; hops <= FAMILY_HOPS && frontier.length; hops++) {
      const next: typeof frontier = [];
      for (const { id, inLaw: before, down: wentDown } of frontier) {
        for (const link of links.get(id) ?? []) {
          if (link.category !== 'family') continue;
          const inLaw = before || MARRIAGE_TYPES.has(link.me) || (wentDown && UP_ROLES.has(link.me));
          if (inLaw && hops > IN_LAW_HOPS) continue;
          const way = inLaw ? seen.inLaw : seen.blood;
          if (way.has(link.other)) continue;
          way.add(link.other);
          if (!family.has(link.other)) family.set(link.other, hops);
          next.push({ id: link.other, inLaw, down: wentDown || DOWN_ROLES.has(link.me) });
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
