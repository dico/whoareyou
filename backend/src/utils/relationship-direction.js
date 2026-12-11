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
 * Birth years first: a row whose birth years contradict it is flagged
 * ('birth_year', high), and one they confirm is left alone. Such rows weigh 5×
 * in the family vote below — without that, a batch of rows reversed the same
 * way can outvote the correct ones.
 *
 * Without birth years ('generation'), a row is judged by the rest of the
 * family: leave the row out, give every person a generation by weighted voting
 * over their other relationships, and flag the row only when
 *   - both ends are still connected, and each end's generation is decided by a
 *     strict majority of its other relationships (no tie), and
 *   - that puts the two exactly the reverse way of the row, and
 *   - the answer is the same whichever end the vote is anchored at, so it does
 *     not hinge on the order people were reached in.
 * Parts of the family that hang off by a single relationship and hold neither
 * end (a child with no other rows, a branch behind one link) do not vote: they
 * can only be placed from where the rest already is, so they would echo it.
 * So a row whose end has no other relationships (a plain fan of children
 * under one parent) is never flagged. When the rest only just outweighs the
 * row — one relationship against this one, a tie if the row itself counted —
 * the finding is 'low': one of the two is wrong, and both are listed, each
 * with the other as evidence. Otherwise 'medium'.
 *
 * Each 'generation' finding carries `evidence`: up to three rel_ids of the
 * rows that make the reverse fit — the shortest chain of them from one end to
 * the other first, then other rows that hold the ends where they are.
 *
 * No birth years are required; they only make it more certain.
 *
 * Pets: "B is A's owner" where B has no last name and A has one is most
 * likely reversed (pets are usually stored with a first name only).
 *
 * @param {Array<{rel_id, c1_id, c2_id, type, c1_birth, c2_birth, c1_last, c2_last}>} rels
 * @returns {Map<number, {reason: 'birth_year'|'generation'|'pet', severity: 'high'|'medium'|'low', evidence?: number[]}>}
 */
const DIRECTIONAL = { parent: -1, grandparent: -2, uncle_aunt: -1, stepparent: -1 };
const SAME_GENERATION = new Set(['spouse', 'sibling', 'cousin', 'partner', 'cohabitant', 'boyfriend_girlfriend', 'ex']);
// Minimum age gap (years) before birth years count as evidence
const MIN_GAP = { parent: 12, grandparent: 30, uncle_aunt: 1, stepparent: 1 };
const MAX_EVIDENCE = 3;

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

  const other = (e, n) => (e.r.c1_id === n ? e.r.c2_id : e.r.c1_id);
  // Where edge e puts n, given the generation of its other end
  const placeOf = (e, n, gOther) => (e.r.c1_id === n ? gOther - e.d : gOther + e.d);

  /** n's votes from its edges except `skip`, from people who have a generation: generation → { w, edges }. */
  function votesAt(n, gen, skip) {
    const votes = new Map();
    for (const e of adj.get(n)) {
      if (e === skip) continue;
      const g0 = gen.get(other(e, n));
      if (g0 === undefined) continue;
      const g = placeOf(e, n, g0);
      const v = votes.get(g) ?? { w: 0, edges: [] };
      v.w += e.w;
      v.edges.push(e);
      votes.set(g, v);
    }
    return votes;
  }

  const tally = new Map(); // settle's scratch: generation → weight

  /**
   * Re-vote the people in `queue` (not `pinned`, and not over `skip`), and again whoever
   * has a neighbour that moved, until stable. A tie keeps the generation one has.
   */
  function settle(gen, queue, pinned, skip) {
    const queued = new Set(queue);
    const limit = 50 * gen.size;
    for (let i = 0; i < queue.length && i < limit; i++) {
      const n = queue[i];
      queued.delete(n);
      let best, bestW = 0, tie = false;
      for (const e of adj.get(n)) {
        if (e === skip) continue;
        const g0 = gen.get(other(e, n));
        if (g0 === undefined) continue;
        const g = placeOf(e, n, g0);
        const w = (tally.get(g) ?? 0) + e.w;
        tally.set(g, w);
        if (w > bestW) { best = g; bestW = w; tie = false; } else if (w === bestW && g !== best) tie = true;
      }
      tally.clear();
      if (best === undefined || tie || gen.get(n) === best) continue;
      gen.set(n, best);
      for (const e of adj.get(n)) {
        const o = other(e, n);
        if (e === skip || o === pinned || queued.has(o) || !gen.has(o)) continue;
        queued.add(o);
        queue.push(o);
      }
    }
    return gen;
  }

  /**
   * Generations of everyone reachable from `root` (at 0) without `skip`, only among `keep`
   * (everyone when null): spread out, then settle.
   */
  function label(root, skip, keep = null) {
    const gen = new Map([[root, 0]]);
    const order = [root];
    for (let i = 0; i < order.length; i++) {
      const n = order[i];
      for (const e of adj.get(n)) {
        if (e === skip) continue;
        const o = other(e, n);
        if (gen.has(o) || (keep && !keep.has(o))) continue;
        gen.set(o, placeOf(e, o, gen.get(n)));
        order.push(o);
      }
    }
    return settle(gen, order.slice(1), root, skip);
  }

  /**
   * The rest of the family's verdict on edge e, the vote anchored at `root`:
   * null unless both ends are decided by a strict majority and that is the reverse.
   */
  function verdict(e, root, keep) {
    const a = e.r.c1_id, b = e.r.c2_id;
    const gen = label(root, e, keep);
    const ga = gen.get(a), gb = gen.get(b);
    if (ga === undefined || gb === undefined || gb - ga !== -e.d) return null;
    const ends = [];
    for (const n of [a, b]) {
      const votes = votesAt(n, gen, e);
      const [top, next] = [...votes.entries()].sort((x, y) => y[1].w - x[1].w);
      if (!top || top[0] !== gen.get(n) || (next && next[1].w === top[1].w)) return null;
      // Would the rest still win with the row's own vote counted?
      const own = votes.get(placeOf(e, n, gen.get(other(e, n))));
      ends.push({ n, top: top[1], clear: top[1].w > (own?.w ?? 0) + e.w });
    }
    return { gen, ends };
  }

  /**
   * The people that can say anything about where e's ends are relative to each other,
   * without e: everyone but the parts that hang off by a single relationship (a bridge)
   * and hold neither end. Null when the ends are not connected without e.
   */
  function relevant(e) {
    const a = e.r.c1_id, b = e.r.c2_id;
    const tin = new Map(), low = new Map(), tout = new Map();
    const byTime = [];
    const cut = []; // subtrees below a bridge, as their top person
    let t = 0;
    const enter = n => { tin.set(n, t); low.set(n, t); byTime.push(n); t++; };
    enter(a);
    const stack = [{ n: a, via: null, i: 0 }];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const list = adj.get(top.n);
      if (top.i < list.length) {
        const x = list[top.i++];
        if (x === e || x === top.via) continue;
        const o = other(x, top.n);
        if (tin.has(o)) { low.set(top.n, Math.min(low.get(top.n), tin.get(o))); continue; }
        enter(o);
        stack.push({ n: o, via: x, i: 0 });
        continue;
      }
      stack.pop();
      tout.set(top.n, t);
      if (!stack.length) continue;
      const up = stack[stack.length - 1].n;
      low.set(up, Math.min(low.get(up), low.get(top.n)));
      if (low.get(top.n) > tin.get(up)) cut.push(top.n);
    }
    if (!tin.has(b)) return null;
    // Cut every subtree below a bridge that does not hold b (a is the root, so never inside)
    const tb = tin.get(b);
    const dropped = new Array(t + 1).fill(0);
    for (const c of cut) {
      if (tin.get(c) <= tb && tb < tout.get(c)) continue;
      dropped[tin.get(c)]++;
      dropped[tout.get(c)]--;
    }
    const keep = new Set();
    for (let i = 0, depth = 0; i < t; i++) {
      depth += dropped[i];
      if (!depth) keep.add(byTime[i]);
    }
    return keep;
  }

  /** The shortest chain of rows that fit `gen` from e's c1 to its c2, without e itself. */
  function chain(gen, e) {
    const a = e.r.c1_id, b = e.r.c2_id;
    const fits = x => x !== e && gen.get(x.r.c2_id) - gen.get(x.r.c1_id) === x.d;
    const via = new Map([[a, null]]);
    const queue = [a];
    while (queue.length && !via.has(b)) {
      const n = queue.shift();
      for (const x of adj.get(n)) {
        const o = other(x, n);
        if (via.has(o) || !fits(x)) continue;
        via.set(o, x);
        queue.push(o);
      }
    }
    if (!via.has(b)) return [];
    const path = [];
    for (let n = b; n !== a; n = other(via.get(n), n)) path.unshift(via.get(n));
    return path;
  }

  // Per connected family of at least three people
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
        const o = other(e, n);
        if (!visited.has(o)) { visited.add(o); stack.push(o); }
      }
    }
    if (comp.length < 3) continue; // too small to say anything

    // A family where every row fits one set of generations has nothing to flag
    const weight = n => adj.get(n).reduce((s, e) => s + e.w, 0);
    const root = comp.reduce((x, y) => (weight(y) > weight(x) ? y : x));
    const whole = label(root, null);
    const inComp = new Set(comp);
    const compEdges = edges.filter(e => inComp.has(e.r.c1_id));
    if (compEdges.every(e => whole.get(e.r.c2_id) - whole.get(e.r.c1_id) === e.d)) continue;

    for (const e of compEdges) {
      if (!(e.r.type in DIRECTIONAL) || e.ev !== 0) continue;
      // An end with no other relationships leaves nothing to judge by
      if (adj.get(e.r.c1_id).length < 2 || adj.get(e.r.c2_id).length < 2) continue;
      const keep = relevant(e);
      if (!keep) continue;
      const fromA = verdict(e, e.r.c1_id, keep);
      if (!fromA) continue;
      const fromB = verdict(e, e.r.c2_id, keep);
      if (!fromB) continue;
      const clear = fromA.ends.every(x => x.clear) && fromB.ends.every(x => x.clear);

      // Evidence: the shortest chain of fitting rows from one end to the other, then
      // the other rows holding the ends where they are, the less certain end first.
      const ends = [fromA.ends[1], fromA.ends[0]].sort((x, y) => x.top.w - y.top.w);
      const evidence = [...new Set([...chain(fromA.gen, e), ...ends.flatMap(x => x.top.edges)])]
        .slice(0, MAX_EVIDENCE)
        .map(x => x.r.rel_id);

      result.set(e.r.rel_id, { reason: 'generation', severity: clear ? 'medium' : 'low', evidence });
    }
  }

  for (const e of edges) {
    if (e.ev === -1) result.set(e.r.rel_id, { reason: 'birth_year', severity: 'high' });
  }

  for (const r of rels) {
    if (r.type === 'owner' && !r.c2_last && r.c1_last) {
      result.set(r.rel_id, { reason: 'pet', severity: 'medium' });
    }
  }

  return result;
}
