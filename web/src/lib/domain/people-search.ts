/**
 * Finding a person by name, and who comes first, for every people search in the app: «@» in
 * the composer (suggestPeople in posts.ts) and the gift pages' WhoPicker. One rule, so a name
 * is found the same way everywhere.
 */
import type { DirectoryPerson, RelationshipGraph } from '#contracts';
import { fold } from './people.ts';

/** The words of a name or a query, folded: «Anne-Lise Øyen» → anne, lise, oyen. */
export const nameWords = (name: string | null | undefined): string[] =>
  fold(name ?? '')
    .split(/[\s-]+/)
    .filter(Boolean);

/**
 * Whether `terms` (nameWords of what is typed) name someone: each word typed starts one of
 * their names («roger k» finds Roger Karlsen). 0 when the first name starts with the first
 * word, 1 when another name does (a last name, a nickname, «Lisbeth» in «Anne Lisbeth»), null
 * for no match. No terms match everyone (0).
 */
export function nameMatch(
  first: string,
  others: readonly (string | null | undefined)[],
  terms: readonly string[]
): 0 | 1 | null {
  if (!terms.length) return 0;
  const names = [first, ...others].flatMap(nameWords);
  if (!terms.every((term) => names.some((w) => w.startsWith(term)))) return null;
  return fold(first).startsWith(terms[0]) ? 0 : 1;
}

/** 0 whom you have tagged, 1 your household and closest family, 2 «Nære» and «Følg», 3 the rest. */
export const nearness = (p: DirectoryPerson): number =>
  p.tagged_by_me ? 0 : p.inner ? 1 : p.family || p.followed ? 2 : 3;

/**
 * How tied each person is to `anchors` (whom the pick is about: the occasion's birthday child,
 * the givers picked already). 0: a relationship with one of them (partner, parent, child,
 * sibling, a friend); 1: two family steps away, or in a current group with one (Teo's class).
 * Someone with no tie is not in the map. Ended relationships don't count.
 */
export function tiesTo(
  anchors: readonly string[],
  graph: RelationshipGraph | undefined,
  people: readonly DirectoryPerson[]
): Map<string, number> {
  const ties = new Map<string, number>();
  if (!anchors.length) return ties;
  const mark = (uuid: string, level: number) => {
    const now = ties.get(uuid);
    if (now === undefined || level < now) ties.set(uuid, level);
  };
  const near = new Set(anchors);

  const family = new Map<string, string[]>();
  for (const r of graph?.relationships ?? []) {
    if (r.ended) continue;
    if (near.has(r.a)) mark(r.b, 0);
    if (near.has(r.b)) mark(r.a, 0);
    if (r.category === 'family') {
      family.set(r.a, [...(family.get(r.a) ?? []), r.b]);
      family.set(r.b, [...(family.get(r.b) ?? []), r.a]);
    }
  }
  for (const a of anchors)
    for (const step of family.get(a) ?? [])
      for (const next of family.get(step) ?? []) mark(next, 1);

  const groups = new Set(people.filter((p) => near.has(p.uuid)).flatMap((p) => p.groups));
  if (groups.size) for (const p of people) if (p.groups.some((g) => groups.has(g))) mark(p.uuid, 1);

  for (const a of anchors) ties.delete(a);
  return ties;
}
