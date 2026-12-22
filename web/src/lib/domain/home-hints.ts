// The «Bor» shortcuts on a person page (PersonHome): someone with no address is offered the
// address of their closest family («Samme adresse som Siv-Anita og Kjetil»), and someone with
// one is offered the partner and children who have none yet («Bor også her? + Amalie»). v1
// had this as one button; here each is one click. A new address in AddressSheet starts with
// the same kind of offer, the partner first (sameAddressHints).
import type { FamilyHome } from '#contracts';
import { formatList } from '#lib/ui/format.ts';
import { addressLine } from './places.ts';

/** Whose address is offered first: parents before a partner before children. */
const JOIN_ORDER = [
  'parent',
  'stepparent',
  'spouse',
  'partner',
  'cohabitant',
  'boyfriend_girlfriend',
  'child',
  'stepchild'
];
/** In the address sheet, where the person has a home already: moving in with a partner first. */
const SAME_ORDER = [
  'spouse',
  'partner',
  'cohabitant',
  'boyfriend_girlfriend',
  'parent',
  'stepparent',
  'child',
  'stepchild'
];
/** Who usually lives with the person: the ones offered to move in. */
const MOVE_IN = ['spouse', 'partner', 'cohabitant', 'child', 'stepchild'];
/** At most this many addresses are offered. */
const MAX_JOIN = 2;

export type JoinHint = { address_id: number; line: string; names: string };
export type HomeHints = { join: JoinHint[]; moveIn: { uuid: string; first_name: string }[] };

const ranker = (order: readonly string[]) => (type: string) => {
  const i = order.indexOf(type);
  return i === -1 ? order.length : i;
};

/** The family's addresses, each once with everyone there, in `order`; `skip` is left out. */
function joinHints(
  family: readonly FamilyHome[],
  order: readonly string[],
  max: number,
  skip: readonly number[] = []
): JoinHint[] {
  const rank = ranker(order);
  const byAddress = new Map<
    number,
    { line: string; names: string[]; uuids: string[]; rank: number }
  >();
  for (const f of family) {
    if (!f.address || skip.includes(f.address.address_id)) continue;
    const entry = byAddress.get(f.address.address_id) ?? {
      line: addressLine(f.address),
      names: [],
      uuids: [],
      rank: rank(f.type)
    };
    if (!entry.uuids.includes(f.uuid)) {
      entry.uuids.push(f.uuid);
      entry.names.push(f.first_name);
    }
    entry.rank = Math.min(entry.rank, rank(f.type));
    byAddress.set(f.address.address_id, entry);
  }
  return [...byAddress.entries()]
    .sort(([, a], [, b]) => a.rank - b.rank || b.names.length - a.names.length)
    .slice(0, max)
    .map(([id, a]) => ({ address_id: id, line: a.line, names: formatList(a.names) }));
}

export function homeHints(family: readonly FamilyHome[], hasHome: boolean): HomeHints {
  if (hasHome) {
    const seen = new Set<string>();
    const moveIn = family
      .filter((f) => !f.address && MOVE_IN.includes(f.type))
      .filter((f) => !seen.has(f.uuid) && Boolean(seen.add(f.uuid)))
      .map((f) => ({ uuid: f.uuid, first_name: f.first_name }));
    return { join: [], moveIn };
  }
  return { join: joinHints(family, JOIN_ORDER, MAX_JOIN), moveIn: [] };
}

/**
 * «Samme adresse som …» at the top of a new address: where the closest family live, the
 * partner first, then parents and children. Where the person lives now (`own`) is left out.
 */
export function sameAddressHints(
  family: readonly FamilyHome[],
  own: readonly number[]
): JoinHint[] {
  return joinHints(family, SAME_ORDER, 3, own);
}
