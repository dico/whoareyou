// Relationships seen from one person. A stored row (contact, related, type) means
// "related is contact's <type>"; seen from related, contact is their inverse
// (a parent row seen from the parent says "child"). The forms speak in what the
// other person is to the one you start from, and these helpers turn that into
// rows and back.
import type { RelationshipType } from '#contracts';
import type { RelationshipRow } from '#lib/api/queries/relationships.ts';
import { relationLabel } from './people.ts';

/** What the other person is to the one you start from: a type, maybe from its other end. */
export type RelationChoice = { type: string; inverse: boolean };

/**
 * An existing relationship as the graph sends it: b is a's type. `mine`: the user added it
 * (with «Bare egne» only those can be changed or removed).
 */
export type EditRelation = { id: number; a: string; b: string; type: string; mine?: boolean };

/** The four quick ones in the tree and on the person page. */
export const QUICK = {
  parent: { type: 'parent', inverse: false },
  child: { type: 'parent', inverse: true },
  partner: { type: 'partner', inverse: false },
  sibling: { type: 'sibling', inverse: false }
} as const satisfies Record<string, RelationChoice>;

export type QuickKind = keyof typeof QUICK;

export function choiceKey(c: RelationChoice): string {
  return c.inverse ? `${c.type}:inverse` : c.type;
}

export function choiceFromKey(key: string): RelationChoice {
  return key.endsWith(':inverse')
    ? { type: key.slice(0, -':inverse'.length), inverse: true }
    : { type: key, inverse: false };
}

/** The word for a choice: the type's name, or its inverse's. */
export function choiceLabel(c: RelationChoice, types: readonly RelationshipType[]): string {
  const type = types.find((t) => t.name === c.type);
  return relationLabel(c.inverse && type ? type.inverse_name : c.type);
}

export type ChoiceOption = { value: string; label: string; category: string };

/** Every choice, family first, then the rest by name. Symmetric types once. */
export function choiceOptions(types: readonly RelationshipType[]): ChoiceOption[] {
  const options: ChoiceOption[] = [];
  for (const t of types) {
    options.push({ value: t.name, label: relationLabel(t.name), category: t.category });
    if (t.inverse_name !== t.name) {
      options.push({
        value: `${t.name}:inverse`,
        label: relationLabel(t.inverse_name),
        category: t.category
      });
    }
  }
  const rank = (o: ChoiceOption) => (o.category === 'family' ? 0 : 1);
  return options.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, 'nb'));
}

/** The row that says "relative is person's <choice>". */
export function rowFor(person: string, relative: string, choice: RelationChoice): RelationshipRow {
  return choice.inverse
    ? { contact: relative, related: person, type: choice.type }
    : { contact: person, related: relative, type: choice.type };
}

/** A stored relationship as the graph sends it: b is a's type. */
type Stored = { a: string; b: string; type: string };

function symmetric(type: string, types: readonly RelationshipType[]): boolean {
  const t = types.find((x) => x.name === type);
  return !t || t.inverse_name === t.name;
}

/** What the other person in `rel` is to `from`. */
export function choiceOf(
  rel: Stored,
  from: string,
  types: readonly RelationshipType[]
): RelationChoice {
  return { type: rel.type, inverse: rel.a !== from && !symmetric(rel.type, types) };
}

/** The change that makes `rel`, seen from `from`, say `choice`: the type, and whether to turn it. */
export function changeFor(
  rel: Stored,
  from: string,
  choice: RelationChoice,
  types: readonly RelationshipType[]
): { type: string; swap: boolean } {
  if (symmetric(choice.type, types)) return { type: choice.type, swap: false };
  const fromIsContact = rel.a === from;
  return { type: choice.type, swap: choice.inverse ? fromIsContact : !fromIsContact };
}

/** «Kari Nordby» → first and last name; one word is a first name only. */
export function splitName(full: string): { first_name: string; last_name: string | null } {
  const words = full.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { first_name: words[0] ?? '', last_name: null };
  return { first_name: words.slice(0, -1).join(' '), last_name: words.at(-1) ?? null };
}
