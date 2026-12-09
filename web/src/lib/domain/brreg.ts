// «Hent fra Brønnøysund» (BrregSheet): what Enhetsregisteret says next to what the group has,
// one row per field. A field the group lacks is new and ticked; one that says the same (in
// other capitals, spaces or with https://) is left out; one that says something else is
// unticked, as the owner's own words may be better («Akrobaten barnehage», not the
// register's «Akrobaten - Barnehage AS»). The org number is the exception: picking the unit
// is the choice, so a different one is ticked too, and later updates find it again.
import type { BrregUnit, GroupPatch } from '#contracts';

export const BRREG_FIELDS = [
  'org_number',
  'name',
  'address',
  'industry',
  'website',
  'email',
  'phone'
] as const;
export type BrregField = (typeof BRREG_FIELDS)[number];

/** The group as it is: its name and contact fields. */
export type BrregGroup = { name: string } & Partial<Record<BrregField, string | null>>;

export type BrregRow = {
  key: BrregField;
  /** What the group has now; null when it has nothing. */
  now: string | null;
  /** What the register says. */
  next: string;
  state: 'new' | 'same' | 'differs';
};

/** 912345678 as «912 345 678». */
export const orgNumberText = (nr: string) =>
  /^\d{9}$/.test(nr) ? nr.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : nr;

/** A text to compare by: no case, no punctuation, one space. */
const plain = (s: string) =>
  s
    .toLocaleLowerCase('nb')
    .replace(/[\s.,;:\-–/()]+/g, ' ')
    .trim();

const SAME_BY: Partial<Record<BrregField, (s: string) => string>> = {
  org_number: (s) => s.replace(/\s/g, ''),
  website: (s) =>
    s
      .toLowerCase()
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/+$/, ''),
  email: (s) => s.toLowerCase().trim(),
  // +47 and spaces aside
  phone: (s) => s.replace(/\D/g, '').replace(/^(?:0047|47)(?=\d{8}$)/, '')
};

/** The rows for every field the register has a value for, in the sheet's order. */
export function brregRows(group: BrregGroup, unit: BrregUnit): BrregRow[] {
  const rows: BrregRow[] = [];
  for (const key of BRREG_FIELDS) {
    const next = unit[key];
    if (!next) continue;
    const now = group[key]?.trim() || null;
    const same = SAME_BY[key] ?? plain;
    rows.push({
      key,
      now,
      next,
      state: !now ? 'new' : same(now) === same(next) ? 'same' : 'differs'
    });
  }
  return rows;
}

/** Ticked until the owner says otherwise: what is new, and the org number of the unit picked. */
export const tickedByDefault = (row: BrregRow) =>
  row.state === 'new' || (row.key === 'org_number' && row.state === 'differs');

/** What to save: the ticked rows, as the group's fields. */
export function brregPatch(
  rows: readonly BrregRow[],
  ticked: (row: BrregRow) => boolean
): GroupPatch {
  const patch: GroupPatch = {};
  for (const row of rows) {
    if (row.state !== 'same' && ticked(row)) patch[row.key] = row.next;
  }
  return patch;
}
