// The person list's logic, apart from the page so it can be unit tested:
// the context line in words, search, filters, sorting and the facet counts.
// Family, following and the context itself come from the backend
// (domain/contacts/closeness.ts); this only puts them into words and filters.
import type { ContactDirectory, ContextLine, DirectoryPerson } from '#contracts';
import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
import { ageOn, formatAgo, formatDayMonth, nextBirthday } from '#lib/ui/format.ts';

export type Show = 'all' | 'family' | 'following';
export type Missing = 'birthday' | 'photo' | 'howwemet';
/**
 * A–Å, Å–A, last mentioned (v1's «Sist kontaktet» is the same: it was set when a post tagged
 * them), newest (v1's «Nylig lagt til») and last opened by you.
 */
export type Sort = 'name' | 'nameDesc' | 'mentioned' | 'added' | 'viewed';
export const SORTS: readonly Sort[] = ['name', 'nameDesc', 'mentioned', 'added', 'viewed'];

/** A sort from the URL or the device, or the usual one. */
export function sortFrom(value: string | null): Sort {
  return SORTS.includes(value as Sort) ? (value as Sort) : 'name';
}

/** Group filter: a group's uuid, or 'none' for people in no group. */
export type GroupFilter = string;

export type Filters = {
  q: string;
  show: Show;
  group: GroupFilter | null;
  /** A label's id. */
  label: number | null;
  missing: Missing | null;
  sort: Sort;
};

const SHOWS: readonly Show[] = ['all', 'family', 'following'];
const MISSING: readonly Missing[] = ['birthday', 'photo', 'howwemet'];

/** Filters from the URL (?q, ?show, ?group, ?label, ?missing, ?sort), with defaults for anything odd. */
export function filtersFrom(params: Pick<URLSearchParams, 'get'>): Filters {
  const show = params.get('show') as Show;
  const missing = params.get('missing') as Missing;
  const label = params.get('label');
  return {
    q: params.get('q') ?? '',
    show: SHOWS.includes(show) ? show : 'all',
    group: params.get('group') || null,
    label: /^\d+$/.test(label ?? '') ? Number(label) : null,
    missing: MISSING.includes(missing) ? missing : null,
    sort: sortFrom(params.get('sort'))
  };
}

/** The query string for filters, leaving defaults out so plain /contacts stays plain. */
export function searchFor(filters: Partial<Filters>): string {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.show && filters.show !== 'all') params.set('show', filters.show);
  if (filters.group) params.set('group', filters.group);
  if (filters.label) params.set('label', String(filters.label));
  if (filters.missing) params.set('missing', filters.missing);
  if (filters.sort && filters.sort !== 'name') params.set('sort', filters.sort);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** Someone to pick in PersonPicker (and RelationSheet). */
export type PickPerson = {
  uuid: string;
  first_name: string;
  last_name: string | null;
  avatar: string | null;
  /** A word or two under the name (years, relation). */
  sub?: string;
};

/** What PersonPicker gives back: someone who is there, or a name for a new person. */
export type Picked = { person: PickPerson } | { newName: string };

export function fullName(p: { first_name: string; last_name: string | null }): string {
  return p.last_name ? `${p.first_name} ${p.last_name}` : p.first_name;
}

/** «Anne Lisbeth J.»: the first name and the last name's first letter. */
export function shortName(p: { first_name: string; last_name: string | null }): string {
  const initial = p.last_name?.trim().charAt(0).toLocaleUpperCase('nb');
  return initial ? `${p.first_name} ${initial}.` : p.first_name;
}

/** A relationship type in words: Forelder, Kollega … (custom types as they are named). */
export function relationLabel(type: string): string {
  const key = `relationships.types.${type}`;
  return hasMessage(key) ? t(key) : type;
}

/** «Familie», «Sosialt», «Jobb»: a kind of relationship. */
export function categoryLabel(category: string): string {
  const key = `relationships.categories.${category}`;
  return hasMessage(key) ? t(key) : category;
}

/**
 * «Ektefelle», «Forelder til Line», «Forelder til Line i 3B» (the group is Line's: «·» read as
 * the person's own), «Prosjektleder · Fosen IKT» …
 */
export function contextText(line: ContextLine | null): string {
  if (!line) return '';
  switch (line.kind) {
    case 'relation':
      return relationLabel(line.type);
    case 'via': {
      const params = { relation: relationLabel(line.type), name: line.person.first_name };
      return line.group
        ? t('people.context.viaGroup', { ...params, group: line.group.name })
        : t('people.context.via', params);
    }
    case 'group':
      return line.title
        ? t('people.context.groupTitle', { title: line.title, group: line.group.name })
        : line.group.name;
    case 'note':
      return line.text;
  }
}

/**
 * «1925–2015 (89 år)» for those who have died, with the age when the whole birth date is
 * known (otherwise it could be a year off); nothing for the living.
 */
export function lifeYears(
  p: Pick<DirectoryPerson, 'birth_year' | 'birth_month' | 'birth_day' | 'deceased_date'>
): string {
  if (!p.deceased_date) return '';
  const died = new Date(p.deceased_date);
  if (!p.birth_year) return `† ${died.getFullYear()}`;
  const years = `${p.birth_year}–${died.getFullYear()}`;
  if (!p.birth_month || !p.birth_day) return years;
  const age = ageOn(p.birth_year, p.birth_month, p.birth_day, died);
  return t('people.lifeYears', { years, age });
}

/** Context and life years on one line. */
export function subline(p: DirectoryPerson): string {
  return [contextText(p.context), lifeYears(p)].filter(Boolean).join(' · ');
}

/** How soon a birthday counts as worth showing instead of when they were last mentioned. */
export const BIRTHDAY_SOON_DAYS = 14;

/**
 * The right-hand column: a birthday coming up, else when they were last mentioned. Sorted by
 * newest or last opened, it says when that was instead.
 */
export function whenText(
  p: DirectoryPerson,
  now = new Date(),
  sort: Sort = 'name'
): { text: string; soon: boolean } {
  if (sort === 'added' || sort === 'viewed') {
    const at = sort === 'added' ? p.added_at : p.viewed_at;
    return { text: at ? formatAgo(at, now) : '', soon: false };
  }
  if (!p.deceased_date && p.birth_day && p.birth_month) {
    const next = nextBirthday(p.birth_day, p.birth_month, p.birth_year, now);
    if (next.inDays <= BIRTHDAY_SOON_DAYS) {
      const date = formatDayMonth(next.date);
      return {
        text: next.age
          ? t('people.birthdayAge', { age: next.age, date })
          : t('people.birthday', { date }),
        soon: true
      };
    }
  }
  return { text: p.last_mentioned_at ? formatAgo(p.last_mentioned_at, now) : '', soon: false };
}

/** Lower case without accents, so «ase» finds Åse and «odegard» finds Ødegård. */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase('nb')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/å/g, 'a')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/** Everything a search looks at for one person, folded once. */
export function searchText(p: DirectoryPerson, groupNames: ReadonlyMap<string, string>): string {
  return fold(
    [
      p.first_name,
      p.last_name,
      p.nickname,
      contextText(p.context),
      ...p.groups.map((uuid) => groupNames.get(uuid))
    ]
      .filter(Boolean)
      .join(' ')
  );
}

export function isMissing(p: DirectoryPerson, missing: Missing): boolean {
  switch (missing) {
    case 'birthday':
      // Pets have no birthday to remember (as a rule): not asked for.
      return p.family && !p.pet && !p.deceased_date && !(p.birth_day && p.birth_month);
    case 'photo':
      return !p.avatar;
    case 'howwemet':
      return !p.family && !p.has_how_we_met;
  }
}

function inShow(p: DirectoryPerson, show: Show): boolean {
  // Family is followed anyway; «Følger» lists the ones you chose.
  return show === 'all' || (show === 'family' ? p.family : p.followed);
}

function inGroup(p: DirectoryPerson, group: GroupFilter | null): boolean {
  if (!group) return true;
  return group === 'none' ? p.groups.length === 0 : p.groups.includes(group);
}

function inLabel(p: DirectoryPerson, label: number | null): boolean {
  return label === null || p.labels.includes(label);
}

export type Counts = {
  show: Record<Show, number>;
  groups: Map<string, number>;
  noGroup: number;
  labels: Map<number, number>;
  missing: Record<Missing, number>;
};

/** Counts for the filters. Each facet is counted within the other active filters. */
export function countFacets(people: readonly DirectoryPerson[], filters: Filters): Counts {
  const counts: Counts = {
    show: { all: 0, family: 0, following: 0 },
    groups: new Map(),
    noGroup: 0,
    labels: new Map(),
    missing: { birthday: 0, photo: 0, howwemet: 0 }
  };
  for (const p of people) {
    const shown = inShow(p, filters.show);
    const grouped = inGroup(p, filters.group);
    const labelled = inLabel(p, filters.label);
    const lacking = !filters.missing || isMissing(p, filters.missing);
    if (grouped && labelled && lacking) {
      counts.show.all++;
      if (inShow(p, 'family')) counts.show.family++;
      if (inShow(p, 'following')) counts.show.following++;
    }
    if (shown && labelled && lacking) {
      for (const uuid of p.groups) counts.groups.set(uuid, (counts.groups.get(uuid) ?? 0) + 1);
      if (!p.groups.length) counts.noGroup++;
    }
    if (shown && grouped && lacking) {
      for (const id of p.labels) counts.labels.set(id, (counts.labels.get(id) ?? 0) + 1);
    }
    if (shown && grouped && labelled) {
      for (const m of MISSING) if (isMissing(p, m)) counts.missing[m]++;
    }
  }
  return counts;
}

const collator = () => new Intl.Collator('nb', { sensitivity: 'base' });

/** The people that pass the filters, sorted. */
export function filterPeople(
  directory: ContactDirectory,
  filters: Filters,
  search: ReadonlyMap<string, string>
): DirectoryPerson[] {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  const list = directory.people.filter(
    (p) =>
      inShow(p, filters.show) &&
      inGroup(p, filters.group) &&
      inLabel(p, filters.label) &&
      (!filters.missing || isMissing(p, filters.missing)) &&
      words.every((w) => search.get(p.uuid)?.includes(w))
  );
  const by = collator();
  const byName = (a: DirectoryPerson, b: DirectoryPerson) => by.compare(fullName(a), fullName(b));
  /** Newest first, those without a time last (by name). */
  const newest =
    (key: 'last_mentioned_at' | 'added_at' | 'viewed_at') =>
    (a: DirectoryPerson, b: DirectoryPerson) =>
      (b[key] ?? '').localeCompare(a[key] ?? '') || byName(a, b);
  switch (filters.sort) {
    case 'mentioned':
      return list.sort(newest('last_mentioned_at'));
    case 'added':
      return list.sort(newest('added_at'));
    case 'viewed':
      return list.sort(newest('viewed_at'));
    case 'nameDesc':
      return list.sort((a, b) => byName(b, a));
    default:
      return list.sort(byName);
  }
}

/** The letter a name is filed under (Æ, Ø and Å after Z, as in Norwegian). */
export function letterOf(p: DirectoryPerson): string {
  const first = p.first_name.trim().charAt(0).toLocaleUpperCase('nb');
  return /\p{L}/u.test(first) ? first : '#';
}
