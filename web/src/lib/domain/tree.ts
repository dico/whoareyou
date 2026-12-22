// The family tree, without drawing it: which people each view shows, what they are to
// the person in the middle, where they stand, and the lines between them. Pure, so the
// rules are tested on their own (tree.test.ts); TreeCanvas only draws the result.
//
// Views (from v1's modes, plan phase 3):
// - family: ancestors, the closest branches beside them (aunts, uncles, cousins, siblings
//   and their children) and descendants
// - ancestors: the direct line up
// - descendants: the direct line down
// - network: every kind of relationship, a few steps out
//
// A stored relationship (a, b, type) means "b is a's type". Partners are drawn side by
// side; children hang from the middle between their parents.
//
// layoutAround draws a few people and their nearest family instead of a view around one
// person (Opprydding: the family around a suggested link), and proposedLink the link «Ja»
// would add.
import type { GraphPerson, GraphRelationship } from '#contracts';

export type TreeView = 'family' | 'ancestors' | 'descendants' | 'network';
// Nettverk is out of the list (11 Dec 2026: one long flat row said nothing). The code stays
// for a node map later (docs/todo.md, phase 8); ?view=network falls back to Familie.
export const TREE_VIEWS: readonly TreeView[] = ['family', 'ancestors', 'descendants'];

export const MIN_GENERATIONS = 1;
export const MAX_GENERATIONS = 6;
export const DEFAULT_GENERATIONS = 3;

/** Node size and spacing, in canvas pixels before zoom (the stage is scaled as a whole). */
export const NODE_W = 124;
export const NODE_H = 96;
const PARTNER_GAP = 12;
const BLOCK_GAP = 28;
const ROW_GAP = 72;
const MARGIN = 40;
/** How high a sibling bracket rises above the cards. */
const SIBLING_RISE = 14;
/** How far a proposed link's arc reaches out beside the cards (it bends to about 3/4 of it). */
const SIDE_BULGE = 48;

const PARENT_TYPES = new Set(['parent', 'stepparent']);
const PARTNER_TYPES = new Set(['spouse', 'partner', 'cohabitant', 'boyfriend_girlfriend']);

/**
 * What someone is to the person in the middle: `up` generations to the nearest shared
 * ancestor and `down` from there (a cousin is 2 up, 2 down), or a partner of someone,
 * or a relationship of its own kind (the network view).
 */
export type Kin =
  | { kind: 'self' }
  | { kind: 'line'; up: number; down: number }
  | { kind: 'partner'; of: string; type: string }
  | { kind: 'related'; of: string; type: string; inverse: boolean };

export type TreeNode = {
  key: string;
  /** null for a placeholder. */
  person: GraphPerson | null;
  /** A placeholder: the parents of `child` are missing (one or both). */
  missingParentsOf?: GraphPerson;
  kin: Kin | null;
  generation: number;
  x: number;
  y: number;
};

/**
 * `sibling`: a bracket over two siblings with no parent drawn in common (layoutAround);
 * `proposed`: a link that is not stored yet (proposedLink); `family`: the lines to one
 * person's parents and children (familyLinks).
 */
export type TreeLink = {
  d: string;
  kind: 'child' | 'partner' | 'ghost' | 'lineage' | 'sibling' | 'proposed' | 'family';
};

/** A parent–child line as drawn: from the parent (or between two parents) down to the child. */
export type TreeEdge = { parent: string; child: string; from: { x: number; y: number } };

export type TreeLayout = {
  nodes: TreeNode[];
  links: TreeLink[];
  edges: TreeEdge[];
  width: number;
  height: number;
};

type Graph = { people: readonly GraphPerson[]; relationships: readonly GraphRelationship[] };

/** Who is linked to whom, in the shapes the views need. */
export function indexGraph(graph: Graph) {
  const people = new Map(graph.people.map((p) => [p.uuid, p]));
  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  const partners = new Map<string, { uuid: string; type: string }[]>();
  const siblings = new Map<string, string[]>();
  const any = new Map<string, { uuid: string; type: string; inverse: boolean }[]>();
  const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  for (const r of graph.relationships) {
    if (!people.has(r.a) || !people.has(r.b)) continue;
    push(any, r.a, { uuid: r.b, type: r.type, inverse: false });
    push(any, r.b, { uuid: r.a, type: r.type, inverse: true });
    if (PARENT_TYPES.has(r.type)) {
      push(parents, r.a, r.b);
      push(children, r.b, r.a);
    } else if (PARTNER_TYPES.has(r.type) && !r.ended) {
      push(partners, r.a, { uuid: r.b, type: r.type });
      push(partners, r.b, { uuid: r.a, type: r.type });
    } else if (r.type === 'sibling') {
      push(siblings, r.a, r.b);
      push(siblings, r.b, r.a);
    }
  }
  return { people, parents, children, partners, siblings, any };
}

export type GraphIndex = ReturnType<typeof indexGraph>;

type Placed = { uuid: string; generation: number; kin: Kin | null; via: string | null };

/**
 * How far a view reaches from the middle: generations up (parents, grandparents …) and down
 * (children, grandchildren …; the side branches go as far down). A number is both.
 */
export type Reach = { up: number; down: number };
const reachOf = (reach: number | Reach): Reach =>
  typeof reach === 'number' ? { up: reach, down: reach } : reach;

/** The people a view shows, with their generation and what they are to the middle. */
export function selectPeople(
  index: GraphIndex,
  center: string,
  view: TreeView,
  reach: number | Reach
): Placed[] {
  const { up: upTo, down: downTo } = reachOf(reach);
  const placed = new Map<string, Placed>();
  const place = (p: Placed) => {
    if (!placed.has(p.uuid) && index.people.has(p.uuid)) placed.set(p.uuid, p);
  };
  place({ uuid: center, generation: 0, kin: { kind: 'self' }, via: null });

  if (view === 'network') {
    let frontier = [center];
    for (let depth = 1; depth <= Math.max(upTo, downTo) && frontier.length; depth++) {
      const next: string[] = [];
      for (const from of frontier) {
        for (const link of index.any.get(from) ?? []) {
          if (placed.has(link.uuid)) continue;
          place({
            uuid: link.uuid,
            generation: depth,
            kin: { kind: 'related', of: from, type: link.type, inverse: link.inverse },
            via: from
          });
          next.push(link.uuid);
        }
      }
      frontier = next;
    }
    return [...placed.values()];
  }

  // Up the direct line.
  const ancestorsAt: string[][] = [[center]];
  if (view !== 'descendants') {
    for (let up = 1; up <= upTo; up++) {
      const level: string[] = [];
      for (const child of ancestorsAt[up - 1] ?? []) {
        for (const parent of index.parents.get(child) ?? []) {
          if (placed.has(parent)) continue;
          place({ uuid: parent, generation: -up, kin: { kind: 'line', up, down: 0 }, via: child });
          level.push(parent);
        }
      }
      ancestorsAt.push(level);
    }
  }

  // Down: from the middle (descendants and family), and in the family view also from
  // parents and grandparents, so siblings, aunts, uncles and cousins come along.
  // `from` is `up` generations above the middle and `fromDown` below the shared ancestor
  // (a sibling: 1 up, 1 down, so its children are 1 up, 2 down: nephews and nieces).
  const descend = (from: string, up: number, fromDown = 0) => {
    let frontier = [from];
    for (let down = fromDown + 1; up === 0 ? down <= downTo : down - up <= downTo; down++) {
      const next: string[] = [];
      for (const parent of frontier) {
        for (const child of index.children.get(parent) ?? []) {
          if (placed.has(child)) continue;
          place({
            uuid: child,
            generation: down - up,
            kin: { kind: 'line', up, down },
            via: parent
          });
          next.push(child);
        }
      }
      if (!next.length) break;
      frontier = next;
    }
  };
  if (view !== 'ancestors') descend(center, 0);
  if (view === 'family') {
    for (let up = 1; up <= Math.min(2, upTo); up++) {
      for (const ancestor of ancestorsAt[up] ?? []) descend(ancestor, up);
    }
    // Siblings with a sibling relationship but no parent in common in the data, and their
    // children. After the parents' children: placed first, a sibling who also has a parent
    // in the data stopped the way down there, and their children were left out (11 Dec 2026).
    // Nothing up (the middle on top): no siblings beside them either.
    for (const sibling of upTo ? (index.siblings.get(center) ?? []) : []) {
      if (placed.has(sibling)) continue;
      place({ uuid: sibling, generation: 0, kin: { kind: 'line', up: 1, down: 1 }, via: center });
      descend(sibling, 1, 1);
    }
  }

  // Partners of everyone shown, beside them (their own families stay out).
  if (view !== 'ancestors') {
    for (const p of [...placed.values()]) {
      for (const partner of index.partners.get(p.uuid) ?? []) {
        place({
          uuid: partner.uuid,
          generation: p.generation,
          kin: { kind: 'partner', of: p.uuid, type: partner.type },
          via: p.uuid
        });
      }
    }
  }
  return [...placed.values()];
}

/**
 * People whose parents could be in the view but are missing: the middle and the direct
 * line up, below the top generation. Not in the network or descendants views.
 */
function missingParents(
  index: GraphIndex,
  placed: readonly Placed[],
  view: TreeView,
  upTo: number
): Placed[] {
  if (view === 'network' || view === 'descendants') return [];
  const shown = new Set(placed.map((p) => p.uuid));
  return placed.filter((p) => {
    if (p.generation <= -upTo) return false;
    const kin = p.kin;
    const onLine = kin?.kind === 'self' || (kin?.kind === 'line' && kin.down === 0);
    if (!onLine) return false;
    const known = (index.parents.get(p.uuid) ?? []).filter((u) => shown.has(u)).length;
    return known < 2;
  });
}

type Block = { members: string[]; generation: number; x: number; order: number };
type Ghost = { key: string; child: string; generation: number };

const EMPTY: TreeLayout = { nodes: [], links: [], edges: [], width: 0, height: 0 };

/** Places everyone: rows by generation, partners side by side, children under parents. */
export function layoutTree(
  graph: Graph,
  center: string,
  view: TreeView,
  reach: number | Reach,
  { placeholders = true }: { placeholders?: boolean } = {}
): TreeLayout {
  const index = indexGraph(graph);
  if (!index.people.has(center)) return EMPTY;
  const placed = selectPeople(index, center, view, reach);

  // Placeholders for missing parents, one per person (only while editing).
  const missing = placeholders ? missingParents(index, placed, view, reachOf(reach).up) : [];
  const ghosts = missing.map((child) => ({
    key: `missing:${child.uuid}`,
    child: child.uuid,
    generation: child.generation - 1
  }));
  return arrange(index, placed, ghosts, { network: view === 'network' });
}

/**
 * Where the placed people stand and the lines between them. `network`: each hangs from the
 * one it was reached by, and partners are not put side by side. `siblingLinks`: a bracket
 * over siblings with no parent drawn in common.
 */
function arrange(
  index: GraphIndex,
  placed: readonly Placed[],
  ghosts: readonly Ghost[],
  { network = false, siblingLinks = false }: { network?: boolean; siblingLinks?: boolean } = {}
): TreeLayout {
  const byUuid = new Map(placed.map((p) => [p.uuid, p]));

  // Parents of each shown person, among those shown (placeholders included).
  const parentsOf = new Map<string, string[]>();
  for (const p of placed) {
    let list: string[];
    if (network) list = p.via ? [p.via] : [];
    else list = (index.parents.get(p.uuid) ?? []).filter((u) => byUuid.has(u));
    parentsOf.set(p.uuid, list);
  }
  for (const g of ghosts) parentsOf.get(g.child)?.push(g.key);

  // Blocks: a person and their partners in the same row, side by side.
  const blockOf = new Map<string, Block>();
  const blocks: Block[] = [];
  const ordered = [...placed].sort((a, b) => a.generation - b.generation);
  for (const p of ordered) {
    if (blockOf.has(p.uuid)) continue;
    const block: Block = {
      members: [p.uuid],
      generation: p.generation,
      x: 0,
      order: blocks.length
    };
    blockOf.set(p.uuid, block);
    if (!network) {
      for (const partner of index.partners.get(p.uuid) ?? []) {
        const other = byUuid.get(partner.uuid);
        if (other && other.generation === p.generation && !blockOf.has(partner.uuid)) {
          block.members.push(partner.uuid);
          blockOf.set(partner.uuid, block);
        }
      }
    }
    blocks.push(block);
  }
  for (const g of ghosts) {
    // Beside the one known parent, if that parent stands alone; otherwise on its own.
    const known = (parentsOf.get(g.child) ?? []).filter((k) => k !== g.key);
    const single = known.length === 1 ? blockOf.get(known[0]) : undefined;
    if (single && single.members.length === 1) {
      single.members.push(g.key);
      blockOf.set(g.key, single);
    } else {
      const block: Block = {
        members: [g.key],
        generation: g.generation,
        x: 0,
        order: blocks.length
      };
      blockOf.set(g.key, block);
      blocks.push(block);
    }
  }

  const widthOf = (b: Block) => b.members.length * NODE_W + (b.members.length - 1) * PARTNER_GAP;
  const rows = new Map<number, Block[]>();
  for (const b of blocks) {
    const row = rows.get(b.generation);
    if (row) row.push(b);
    else rows.set(b.generation, [b]);
  }
  const gens = [...rows.keys()].sort((a, b) => a - b);

  // Which blocks are linked to which, up and down.
  const ups = new Map<Block, Set<Block>>();
  const downs = new Map<Block, Set<Block>>();
  for (const [child, list] of parentsOf) {
    const cb = blockOf.get(child);
    for (const parent of list) {
      const pb = blockOf.get(parent);
      if (!cb || !pb || cb === pb) continue;
      (ups.get(cb) ?? ups.set(cb, new Set()).get(cb)!).add(pb);
      (downs.get(pb) ?? downs.set(pb, new Set()).get(pb)!).add(cb);
    }
  }

  const centerOf = (b: Block) => b.x + widthOf(b) / 2;
  const mean = (list: Iterable<Block>) => {
    let sum = 0;
    let n = 0;
    for (const b of list) {
      sum += centerOf(b);
      n++;
    }
    return n ? sum / n : null;
  };

  /**
   * Lays a row out at the wanted centres, keeping its order and the gaps: the average of
   * pushing overlaps to the right and pushing them to the left, which keeps both rules
   * and does not drift to one side.
   */
  const pack = (row: Block[], want: (b: Block) => number) => {
    const w = row.map(widthOf);
    const wish = row.map((b, i) => want(b) - w[i] / 2);
    const right = [...wish];
    for (let i = 1; i < row.length; i++) {
      right[i] = Math.max(right[i], right[i - 1] + w[i - 1] + BLOCK_GAP);
    }
    const left = [...wish];
    for (let i = row.length - 2; i >= 0; i--) {
      left[i] = Math.min(left[i], left[i + 1] - w[i] - BLOCK_GAP);
    }
    row.forEach((b, i) => (b.x = (left[i] + right[i]) / 2));
  };

  // Start: each row in discovery order, so linked blocks begin near each other.
  for (const g of gens) {
    const row = rows.get(g)!;
    let x = 0;
    for (const b of row) {
      b.x = x;
      x += widthOf(b) + BLOCK_GAP;
    }
  }

  // Sweeps: order each row by where its links are, then move blocks towards them.
  const sweep = (order: number[], links: Map<Block, Set<Block>>) => {
    for (const g of order) {
      const row = rows.get(g)!;
      const target = new Map(row.map((b) => [b, mean(links.get(b) ?? []) ?? centerOf(b)]));
      row.sort((a, b) => target.get(a)! - target.get(b)! || a.order - b.order);
      pack(row, (b) => target.get(b)!);
    }
  };
  for (let i = 0; i < 6; i++) {
    sweep(gens, ups);
    sweep([...gens].reverse(), downs);
  }
  // Settle: parents over the middle of their children, children under their parents.
  for (let i = 0; i < 4; i++) {
    for (const g of [...gens].reverse()) {
      const row = rows.get(g)!;
      pack(row, (b) => mean(downs.get(b) ?? []) ?? centerOf(b));
    }
    for (const g of gens) {
      const row = rows.get(g)!;
      pack(row, (b) => mean(ups.get(b) ?? []) ?? centerOf(b));
    }
  }

  // Coordinates.
  let minX = Infinity;
  let maxX = -Infinity;
  for (const b of blocks) {
    minX = Math.min(minX, b.x);
    maxX = Math.max(maxX, b.x + widthOf(b));
  }
  const shift = MARGIN - minX;
  const rowY = new Map(gens.map((g, i) => [g, MARGIN + i * (NODE_H + ROW_GAP)]));
  const pos = new Map<string, { x: number; y: number }>();
  for (const b of blocks) {
    b.members.forEach((m, i) => {
      pos.set(m, { x: b.x + shift + i * (NODE_W + PARTNER_GAP), y: rowY.get(b.generation)! });
    });
  }

  const nodes: TreeNode[] = [
    ...placed.map((p) => ({
      key: p.uuid,
      person: index.people.get(p.uuid)!,
      kin: p.kin,
      generation: p.generation,
      ...pos.get(p.uuid)!
    })),
    ...ghosts.map((g) => ({
      key: g.key,
      person: null,
      missingParentsOf: index.people.get(g.child)!,
      kin: null,
      generation: g.generation,
      ...pos.get(g.key)!
    }))
  ];

  const { links, edges } = linksFor(blocks, parentsOf, pos, new Set(ghosts.map((g) => g.key)));
  if (siblingLinks) links.push(...siblingBrackets(index, parentsOf, pos));
  return {
    nodes,
    links,
    edges,
    width: maxX - minX + 2 * MARGIN,
    height: gens.length * (NODE_H + ROW_GAP) - ROW_GAP + 2 * MARGIN
  };
}

/** Partner lines inside blocks, and lines from each set of parents down to their children. */
function linksFor(
  blocks: readonly Block[],
  parentsOf: ReadonlyMap<string, string[]>,
  pos: ReadonlyMap<string, { x: number; y: number }>,
  ghosts: ReadonlySet<string>
): { links: TreeLink[]; edges: TreeEdge[] } {
  const links: TreeLink[] = [];
  const edges: TreeEdge[] = [];
  const midY = NODE_H / 2;
  for (const b of blocks) {
    for (let i = 1; i < b.members.length; i++) {
      const left = pos.get(b.members[i - 1])!;
      const ghost = ghosts.has(b.members[i]);
      links.push({
        d: `M${left.x + NODE_W},${left.y + midY} H${left.x + NODE_W + PARTNER_GAP}`,
        kind: ghost ? 'ghost' : 'partner'
      });
    }
  }

  // Children grouped by their set of parents: one line down, a bar, a line to each child.
  const families = new Map<string, { parents: string[]; children: string[] }>();
  for (const [child, parents] of parentsOf) {
    if (!parents.length || !pos.has(child)) continue;
    const key = [...parents].sort().join('+');
    const family = families.get(key) ?? { parents, children: [] };
    family.children.push(child);
    families.set(key, family);
  }
  for (const { parents, children } of families.values()) {
    const ps = parents.map((p) => pos.get(p)).filter((p) => p !== undefined);
    if (!ps.length) continue;
    // Two partners side by side: from the line between them; otherwise from below each.
    const together =
      ps.length === 2 &&
      ps[0].y === ps[1].y &&
      Math.abs(ps[0].x - ps[1].x) === NODE_W + PARTNER_GAP;
    const tops = together
      ? [{ x: (ps[0].x + ps[1].x) / 2 + NODE_W / 2, y: ps[0].y + midY }]
      : ps.map((p) => ({ x: p.x + NODE_W / 2, y: p.y + NODE_H }));
    const kids = children.map((c) => pos.get(c)!);
    const barY = kids[0].y - ROW_GAP / 2;
    const xs = [...tops.map((top) => top.x), ...kids.map((k) => k.x + NODE_W / 2)];
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const ghost = parents.length === 1 && ghosts.has(parents[0]);
    const d = [
      ...tops.map((top) => `M${top.x},${top.y} V${barY}`),
      left !== right ? `M${left},${barY} H${right}` : '',
      ...kids.map((k) => `M${k.x + NODE_W / 2},${barY} V${k.y}`)
    ]
      .filter(Boolean)
      .join(' ');
    links.push({ d, kind: ghost ? 'ghost' : 'child' });
    for (const child of children) {
      for (const parent of parents) {
        const p = pos.get(parent);
        if (!p) continue;
        const from = together ? tops[0] : { x: p.x + NODE_W / 2, y: p.y + NODE_H };
        edges.push({ parent, child, from });
      }
    }
  }
  return { links, edges };
}

/** A bracket over two siblings in the same row who have no parent drawn in common. */
function siblingBrackets(
  index: GraphIndex,
  parentsOf: ReadonlyMap<string, string[]>,
  pos: ReadonlyMap<string, { x: number; y: number }>
): TreeLink[] {
  const links: TreeLink[] = [];
  for (const [a, list] of index.siblings) {
    const pa = pos.get(a);
    if (!pa) continue;
    for (const b of list) {
      const pb = pos.get(b);
      if (a > b || !pb || pa.y !== pb.y) continue;
      const shared = (parentsOf.get(a) ?? []).some((p) => parentsOf.get(b)?.includes(p));
      if (shared) continue;
      const top = pa.y - SIBLING_RISE;
      links.push({
        d: `M${pa.x + NODE_W / 2},${pa.y} V${top} H${pb.x + NODE_W / 2} V${pb.y}`,
        kind: 'sibling'
      });
    }
  }
  return links;
}

/** How many generations apart a stored relationship puts b from a ("b is a's type"). */
const GENERATION_STEP: Record<string, number> = {
  parent: -1,
  stepparent: -1,
  child: 1,
  stepchild: 1,
  sibling: 0,
  spouse: 0,
  partner: 0,
  cohabitant: 0,
  boyfriend_girlfriend: 0
};
/** Less sure: used only for someone the steps above do not reach. */
const WEAK_STEP: Record<string, number> = {
  grandparent: -2,
  grandchild: 2,
  uncle_aunt: -1,
  nephew_niece: 1,
  cousin: 0,
  ex: 0
};

/**
 * The people in `core` and their nearest family: parents, partners, children and siblings
 * (with the parents' other children), so the families on both sides of a link show.
 */
export function nearestFamily(index: GraphIndex, core: readonly string[]): string[] {
  const out = new Set<string>();
  const add = (list: readonly string[] | undefined) => {
    for (const u of list ?? []) if (index.people.has(u)) out.add(u);
  };
  add(core);
  for (const c of core) {
    add(index.parents.get(c));
    for (const parent of index.parents.get(c) ?? []) add(index.children.get(parent));
    add(index.partners.get(c)?.map((p) => p.uuid));
    add(index.children.get(c));
    add(index.siblings.get(c));
  }
  return [...out];
}

/**
 * One person and their closest family, as the family portal's tree shows them (docs/portal.md
 * «Slektstre»): parents and grandparents (through the parents, or stored as grandparents),
 * siblings (stored, or the parents' other children), partners and children. The person first.
 */
export function closestFamily(index: GraphIndex, uuid: string): string[] {
  if (!index.people.has(uuid)) return [];
  const parents = index.parents.get(uuid) ?? [];
  const grandparents = [
    ...parents.flatMap((p) => index.parents.get(p) ?? []),
    ...(index.any.get(uuid) ?? [])
      .filter((r) => r.type === 'grandparent' && !r.inverse)
      .map((r) => r.uuid)
  ];
  const siblings = [
    ...(index.siblings.get(uuid) ?? []),
    ...parents.flatMap((p) => index.children.get(p) ?? [])
  ];
  const partners = (index.partners.get(uuid) ?? []).map((p) => p.uuid);
  const children = index.children.get(uuid) ?? [];
  return [...new Set([uuid, ...parents, ...grandparents, ...siblings, ...partners, ...children])];
}

/**
 * A family tree around a few people (`core`, the first one in row 0) and their nearest
 * family. Generations come from the stored relationships between them: parents, partners
 * and siblings first, then grandparents, aunts and cousins, and last `link` (a link not
 * stored yet: «from is to's type»). Siblings without a parent in the drawing get a bracket.
 */
export function layoutAround(
  graph: Graph,
  core: readonly string[],
  link?: { from: string; to: string; type: string }
): TreeLayout {
  const index = indexGraph(graph);
  const shown = nearestFamily(index, core);
  const first = core.find((c) => index.people.has(c));
  if (!first) return EMPTY;
  const inShown = new Set(shown);

  // Steps from each person: [to, generations apart, cost]. The cheapest way wins.
  const steps = new Map<string, [string, number, number][]>();
  const step = (a: string, b: string, apart: number, cost: number) => {
    if (!inShown.has(a) || !inShown.has(b) || a === b) return;
    steps.set(a, [...(steps.get(a) ?? []), [b, apart, cost]]);
    steps.set(b, [...(steps.get(b) ?? []), [a, -apart, cost]]);
  };
  for (const r of graph.relationships) {
    if (r.type in GENERATION_STEP && !(PARTNER_TYPES.has(r.type) && r.ended)) {
      step(r.a, r.b, GENERATION_STEP[r.type], 1);
    } else if (r.type in WEAK_STEP) step(r.a, r.b, WEAK_STEP[r.type], 10);
  }
  if (link) step(link.to, link.from, GENERATION_STEP[link.type] ?? WEAK_STEP[link.type] ?? 0, 100);

  // Cheapest first (a handful of people: a scan for the next one is enough). Someone no
  // step reaches is left out.
  const generation = new Map<string, number>();
  const open = new Map<string, { cost: number; generation: number }>([
    [first, { cost: 0, generation: 0 }]
  ]);
  const placed: Placed[] = [];
  while (open.size) {
    let at = first;
    let next: { cost: number; generation: number } | undefined;
    for (const [u, o] of open) {
      if (!next || o.cost < next.cost) [at, next] = [u, o];
    }
    open.delete(at);
    if (!next || generation.has(at)) continue;
    generation.set(at, next.generation);
    placed.push({ uuid: at, generation: next.generation, kin: null, via: null });
    for (const [to, apart, cost] of steps.get(at) ?? []) {
      const was = open.get(to);
      if (generation.has(to) || (was && was.cost <= next.cost + cost)) continue;
      open.set(to, { cost: next.cost + cost, generation: next.generation + apart });
    }
  }
  return arrange(index, placed, [], { siblingLinks: true });
}

/**
 * The link «Ja» would add, between two drawn people, so it never runs along the lines that
 * are there: a dip under the row when they stand side by side; a curve from the lower edge of
 * the one higher up to the top of the other when nobody stands between; otherwise an arc out
 * to the side (the side with fewer people in between), from the side of one card to the other.
 */
export function proposedLink(
  layout: Pick<TreeLayout, 'nodes'>,
  from: string,
  to: string
): TreeLink | null {
  const a = layout.nodes.find((n) => n.key === from);
  const b = layout.nodes.find((n) => n.key === to);
  if (!a || !b || a === b) return null;
  const [top, low] = a.y <= b.y ? [a, b] : [b, a];
  const tx = top.x + NODE_W / 2;
  const lx = low.x + NODE_W / 2;
  const y1 = top.y + NODE_H;
  if (top.y === low.y) {
    const dip = y1 + ROW_GAP * 0.5;
    return { d: `M${tx},${y1} C${tx},${dip} ${lx},${dip} ${lx},${y1}`, kind: 'proposed' };
  }
  const between = layout.nodes.filter((n) => n.y > top.y && n.y < low.y);
  if (!between.length && Math.abs(tx - lx) >= NODE_W) {
    const mid = (y1 + low.y) / 2;
    return { d: `M${tx},${y1} C${tx},${mid} ${lx},${mid} ${lx},${low.y}`, kind: 'proposed' };
  }
  const centre = (n: TreeNode) => n.x + NODE_W / 2;
  const leftOf = between.filter((n) => centre(n) < Math.min(tx, lx)).length;
  const rightOf = between.filter((n) => centre(n) > Math.max(tx, lx)).length;
  const left = leftOf <= rightOf;
  const ax = left ? top.x : top.x + NODE_W;
  const bx = left ? low.x : low.x + NODE_W;
  const out = left ? Math.min(ax, bx) - SIDE_BULGE : Math.max(ax, bx) + SIDE_BULGE;
  const ay = top.y + NODE_H / 2;
  const by = low.y + NODE_H / 2;
  return { d: `M${ax},${ay} C${out},${ay} ${out},${by} ${bx},${by}`, kind: 'proposed' };
}

/**
 * The line from one person to another along the drawn parent–child lines (Per → Jonas),
 * to highlight how the selected person is related to the one in the middle. Empty when
 * they are not linked that way (a partner, or the same person).
 */
export function lineageLinks(
  layout: Pick<TreeLayout, 'nodes' | 'edges'>,
  from: string,
  to: string
): TreeLink[] {
  if (from === to) return [];
  const steps = new Map<string, TreeEdge[]>();
  for (const e of layout.edges) {
    steps.set(e.parent, [...(steps.get(e.parent) ?? []), e]);
    steps.set(e.child, [...(steps.get(e.child) ?? []), e]);
  }
  // Breadth first from `to`, remembering the edge each person was reached by.
  const via = new Map<string, TreeEdge | null>([[to, null]]);
  let frontier = [to];
  while (frontier.length && !via.has(from)) {
    const next: string[] = [];
    for (const at of frontier) {
      for (const e of steps.get(at) ?? []) {
        const other = e.parent === at ? e.child : e.parent;
        if (via.has(other) || other.startsWith('missing:')) continue;
        via.set(other, e);
        next.push(other);
      }
    }
    frontier = next;
  }
  if (!via.has(from)) return [];
  const at = new Map(layout.nodes.map((n) => [n.key, n]));
  const links: TreeLink[] = [];
  for (let key = from, e = via.get(key); e; e = via.get(key)) {
    const d = edgePath(e, at);
    if (d) links.push({ d, kind: 'lineage' });
    key = e.parent === key ? e.child : e.parent;
  }
  return links;
}

/** One parent–child line on its own: down from the parents, along the row, down to the child. */
function edgePath(e: TreeEdge, at: ReadonlyMap<string, TreeNode>): string | null {
  const child = at.get(e.child);
  if (!child) return null;
  const cx = child.x + NODE_W / 2;
  const barY = child.y - ROW_GAP / 2;
  return `M${e.from.x},${e.from.y} V${barY} H${cx} V${child.y}`;
}

/**
 * The lines from one person up to their parents and down to each of their children, on
 * their own, so whose children are whose shows where the shared row line runs on (the
 * person pointed at or selected, 11 Dec 2026).
 */
export function familyLinks(layout: Pick<TreeLayout, 'nodes' | 'edges'>, uuid: string): TreeLink[] {
  const at = new Map(layout.nodes.map((n) => [n.key, n]));
  const seen = new Set<string>();
  const links: TreeLink[] = [];
  for (const e of layout.edges) {
    if (e.parent !== uuid && e.child !== uuid) continue;
    if (e.parent.startsWith('missing:')) continue;
    const d = edgePath(e, at);
    // Two parents drawn together share one line down to each child.
    if (d && !seen.has(d)) {
      seen.add(d);
      links.push({ d, kind: 'family' });
    }
    // Partners side by side: the children's line starts between them, so the short line
    // from card to card is part of it (11 Dec 2026: it stayed grey).
    const parent = at.get(e.parent);
    if (parent && e.from.x !== parent.x + NODE_W / 2) {
      const edge = e.from.x > parent.x ? parent.x + NODE_W : parent.x;
      const [x1, x2] = [edge, 2 * e.from.x - edge].sort((a, b) => a - b);
      const gap = `M${x1},${e.from.y} H${x2}`;
      if (!seen.has(gap)) {
        seen.add(gap);
        links.push({ d: gap, kind: 'family' });
      }
    }
  }
  return links;
}

/** What the tree can leave out: the dead, and kinds of relationship (network view). */
export type TreeFilter = { deceased: boolean; hiddenCategories: readonly string[] };
export const NO_FILTER: TreeFilter = { deceased: true, hiddenCategories: [] };

/** How many things the filter hides, for the badge on the button. */
export const filterCount = (f: TreeFilter) => (f.deceased ? 0 : 1) + f.hiddenCategories.length;

/** The graph without what the filter hides. The person in the middle always stays. */
export function filterGraph<G extends Graph>(graph: G, filter: TreeFilter, keep: string | null): G {
  if (!filterCount(filter)) return graph;
  const people = graph.people.filter((p) => filter.deceased || !p.deceased || p.uuid === keep);
  const shown = new Set(people.map((p) => p.uuid));
  const hidden = new Set(filter.hiddenCategories);
  const relationships = graph.relationships.filter(
    (r) => shown.has(r.a) && shown.has(r.b) && !hidden.has(r.category)
  );
  return { ...graph, people, relationships };
}

/** The kinship words in the tree's own terms (gender-neutral, plan 2026-12-05). */
export type KinWord =
  | { key: 'self' }
  | { key: 'type'; type: string }
  | {
      key:
        'greatGrandparent' | 'greatGreatGrandparent' | 'greatGrandchild' | 'greatGreatGrandchild';
    }
  | { key: 'partnerOf'; of: string }
  | { key: 'relatedTo'; type: string; inverse: boolean; of: string }
  | null;

/** What a node is to the middle, as a word to translate (people.ts names relation types). */
export function kinWord(kin: Kin | null): KinWord {
  if (!kin) return null;
  switch (kin.kind) {
    case 'self':
      return { key: 'self' };
    case 'partner':
      return { key: 'partnerOf', of: kin.of };
    case 'related':
      return { key: 'relatedTo', type: kin.type, inverse: kin.inverse, of: kin.of };
    case 'line': {
      const { up, down } = kin;
      if (down === 0) {
        if (up === 1) return { key: 'type', type: 'parent' };
        if (up === 2) return { key: 'type', type: 'grandparent' };
        return { key: up === 3 ? 'greatGrandparent' : 'greatGreatGrandparent' };
      }
      if (up === 0) {
        if (down === 1) return { key: 'type', type: 'child' };
        if (down === 2) return { key: 'type', type: 'grandchild' };
        return { key: down === 3 ? 'greatGrandchild' : 'greatGreatGrandchild' };
      }
      if (up === 1 && down === 1) return { key: 'type', type: 'sibling' };
      if (up === 2 && down === 1) return { key: 'type', type: 'uncle_aunt' };
      if (up === 1 && down === 2) return { key: 'type', type: 'nephew_niece' };
      if (up === 2 && down === 2) return { key: 'type', type: 'cousin' };
      return null;
    }
  }
}

/** Relationships touching a person, as the graph has them. */
export function relationshipsOf(graph: Graph, uuid: string): GraphRelationship[] {
  return graph.relationships.filter((r) => r.a === uuid || r.b === uuid);
}

/** How many of the person's parents are known (any parent kind). */
export function parentCount(index: GraphIndex, uuid: string): number {
  return index.parents.get(uuid)?.length ?? 0;
}

/** The person's current partners. */
export function partnersOf(index: GraphIndex, uuid: string): GraphPerson[] {
  return (index.partners.get(uuid) ?? [])
    .map((p) => index.people.get(p.uuid))
    .filter((p): p is GraphPerson => p !== undefined);
}

/**
 * Reads ?view=, ?up= and ?down= leniently: anything odd falls back to the defaults. ?gen=
 * (before up and down could differ, 11 Dec 2026) still counts for both. Up or down can be 0
 * (the middle on top, or at the bottom), the views that need one make it at least 1.
 */
export function treeParams(params: Pick<URLSearchParams, 'get'>): { view: TreeView } & Reach {
  const view = params.get('view');
  const count = (key: string, min: number) => {
    const raw = params.get(key);
    const n = raw === null || raw === '' ? NaN : Number(raw);
    return Number.isInteger(n) && n >= min && n <= MAX_GENERATIONS ? n : null;
  };
  const both = count('gen', MIN_GENERATIONS) ?? DEFAULT_GENERATIONS;
  return {
    view: TREE_VIEWS.includes(view as TreeView) ? (view as TreeView) : 'family',
    up: count('up', 0) ?? both,
    down: count('down', 0) ?? both
  };
}
