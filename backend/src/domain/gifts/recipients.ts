// Which recipient on an occasion's list a gift is for (draft 03c), and how a typed giver's
// name is compared. No database here, so the rules are unit tested.
//
// A gift made in v2 points at its recipient (gift_orders.recipient_id). A gift from v1 does
// not; it is matched by its recipients: the list row with the same people and groups, or else
// the first row that has them all. A gift that matches no row stands for a recipient of its
// own until someone puts them on the list («v:» and their uuids).

/** A gift that is ordered or further on is picked, and counts in «Brukt» (draft 03c). */
export const isPastIdea = (status: string | undefined) =>
  status !== undefined && status !== 'idea' && status !== 'cancelled';

/** A person or group on a gift or a list row: «c:<uuid>» or «g:<uuid>». */
export type MemberKey = string;

export type ListRow = { id: number; members: readonly MemberKey[] };

export type GiftTarget = { recipient_id: number | null; recipientKeys: readonly MemberKey[] };

export const contactKey = (uuid: string): MemberKey => `c:${uuid}`;
export const groupKey = (uuid: string): MemberKey => `g:${uuid}`;

/** The list row a gift is for, or null (no row has its people, or it has none). */
export function rowFor(gift: GiftTarget, rows: readonly ListRow[]): number | null {
  if (gift.recipient_id !== null && rows.some((r) => r.id === gift.recipient_id)) return gift.recipient_id;
  const keys = gift.recipientKeys;
  if (!keys.length) return null;
  const same = rows.find((r) => r.members.length === keys.length && keys.every((k) => r.members.includes(k)));
  if (same) return same.id;
  return rows.find((r) => keys.every((k) => r.members.includes(k)))?.id ?? null;
}

/** The key of a recipient that is only on gifts: the same people give the same key. */
export function virtualKey(keys: readonly MemberKey[]): string {
  return `v:${[...keys].sort().join(',')}`;
}

/** «Mormor og morfar», «mormor & morfar» and «Mormor  &  Morfar» are the same name. */
export function normalName(text: string): string {
  return text
    .toLocaleLowerCase('nb')
    .replace(/\s+(og|and|\+)\s+|\s*[&+]\s*/g, ' & ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The names a list of people can be typed as: «Aud & Leif», «Aud & Leif Nordby», «Aud Nordby & Leif Nordby». */
export function namesFor(people: readonly { first_name: string; last_name: string | null }[]): string[] {
  if (!people.length) return [];
  const firsts = people.map((p) => p.first_name).join(' & ');
  const fulls = people.map((p) => [p.first_name, p.last_name].filter(Boolean).join(' ')).join(' & ');
  const last = people[0]?.last_name;
  const shared = last && people.every((p) => p.last_name === last) ? `${firsts} ${last}` : null;
  return [...new Set([firsts, fulls, ...(shared ? [shared] : [])].map(normalName))];
}
