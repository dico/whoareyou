/**
 * Find relationships that are probably stored in the wrong direction.
 *
 * A row (contact_id = A, related_contact_id = B, type T) means "B is A's T"
 * (see docs/relationships.md). Directional family types imply a generation
 * step between A and B; symmetric ones imply the same generation:
 *
 *   parent      gen(B) = gen(A) - 1
 *   grandparent gen(B) = gen(A) - 2
 *   uncle_aunt  gen(B) = gen(A) - 1
 *   stepparent  gen(B) = gen(A) - 1
 *   spouse, sibling, cousin, partner, … gen(B) = gen(A)
 *
 * We give every person a generation by weighted voting over all their
 * relationships (per connected family), then flag directional rows that only
 * fit the family if they are reversed. Birth years are the strongest
 * evidence: a row whose birth years contradict it is flagged even when the
 * graph is unsure, and such rows weigh 5× in the vote — without that, a batch
 * of rows reversed the same way can outvote the correct ones.
 *
 * No birth years are required; they only make it more certain.
 *
 * Pets: "B is A's owner" where B has no last name and A has one is most
 * likely reversed (pets are usually stored with a first name only).
 *
 * @param {Array<{rel_id, c1_id, c2_id, type, c1_birth, c2_birth, c1_last, c2_last}>} rels
 * @returns {Map<number, {reason: 'birth_year'|'generation'|'pet', severity: 'high'|'medium'}>}
 */
const DIRECTIONAL = { parent: -1, grandparent: -2, uncle_aunt: -1, stepparent: -1 };
const SAME_GENERATION = new Set(['spouse', 'sibling', 'cousin', 'partner', 'cohabitant', 'boyfriend_girlfriend', 'ex']);
// Minimum age gap (years) before birth years count as evidence
const MIN_GAP = { parent: 12, grandparent: 30, uncle_aunt: 1, stepparent: 1 };

function birthEvidence(r) {
  if (!r.c1_birth || !r.c2_birth) return 0;
  const gap = r.c1_birth - r.c2_birth; // > 0: c2 (the parent/aunt/…) is older, as it should be
  if (gap >= MIN_GAP[r.type]) return 1;
  if (-gap >= MIN_GAP[r.type]) return -1;
  return 0;
}

export function findReversedRelationships(rels) {
  const result = new Map();

  // Edges with the generation step they imply (oriented by birth years when known)
  const edges = [];
  for (const r of rels) {
    if (r.c1_id === r.c2_id) continue;
    if (r.type in DIRECTIONAL) {
      const ev = birthEvidence(r);
      const d = ev === -1 ? -DIRECTIONAL[r.type] : DIRECTIONAL[r.type];
      edges.push({ r, d, w: ev ? 5 : 1, ev });
    } else if (SAME_GENERATION.has(r.type)) {
      edges.push({ r, d: 0, w: 1, ev: 0 });
    }
  }

  const adj = new Map();
  const link = (a, e) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(e); };
  for (const e of edges) { link(e.r.c1_id, e); link(e.r.c2_id, e); }

  // Per connected family: anchor the best-connected person at 0, spread
  // outwards, then re-vote until stable.
  const gen = new Map();
  const visited = new Set();
  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    const comp = [];
    const stack = [start];
    visited.add(start);
    while (stack.length) {
      const n = stack.pop();
      comp.push(n);
      for (const e of adj.get(n)) {
        const o = e.r.c1_id === n ? e.r.c2_id : e.r.c1_id;
        if (!visited.has(o)) { visited.add(o); stack.push(o); }
      }
    }
    if (comp.length < 3) continue; // too small to say anything

    const weight = n => adj.get(n).reduce((s, e) => s + e.w, 0);
    const root = comp.reduce((a, b) => (weight(b) > weight(a) ? b : a));
    gen.set(root, 0);
    const queue = [root];
    while (queue.length) {
      const n = queue.shift();
      for (const e of adj.get(n)) {
        const isC1 = e.r.c1_id === n;
        const o = isC1 ? e.r.c2_id : e.r.c1_id;
        if (gen.has(o)) continue;
        gen.set(o, gen.get(n) + (isC1 ? e.d : -e.d));
        queue.push(o);
      }
    }
    for (let iter = 0; iter < 50; iter++) {
      let changed = false;
      for (const n of comp) {
        if (n === root) continue;
        const votes = new Map();
        for (const e of adj.get(n)) {
          const isC1 = e.r.c1_id === n;
          const o = isC1 ? e.r.c2_id : e.r.c1_id;
          if (!gen.has(o)) continue;
          const g = isC1 ? gen.get(o) - e.d : gen.get(o) + e.d;
          votes.set(g, (votes.get(g) || 0) + e.w);
        }
        const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
        if (!ranked.length || (ranked[1] && ranked[1][1] === ranked[0][1])) continue;
        if (gen.get(n) !== ranked[0][0]) { gen.set(n, ranked[0][0]); changed = true; }
      }
      if (!changed) break;
    }
  }

  for (const e of edges) {
    if (!(e.r.type in DIRECTIONAL)) continue;
    const expected = DIRECTIONAL[e.r.type];
    if (e.ev === -1) {
      result.set(e.r.rel_id, { reason: 'birth_year', severity: 'high' });
      continue;
    }
    if (e.ev === 1) continue; // birth years confirm the stored direction
    const g1 = gen.get(e.r.c1_id), g2 = gen.get(e.r.c2_id);
    if (g1 === undefined || g2 === undefined) continue;
    if (g2 - g1 === -expected) result.set(e.r.rel_id, { reason: 'generation', severity: 'medium' });
  }

  for (const r of rels) {
    if (r.type === 'owner' && !r.c2_last && r.c1_last) {
      result.set(r.rel_id, { reason: 'pet', severity: 'medium' });
    }
  }

  return result;
}
