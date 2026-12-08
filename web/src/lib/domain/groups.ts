// Groups (v1's companies) in the app: icons and words, the group list's filters, and the group
// page's families, people and coming birthdays. Who is a child and who is family comes from the
// backend (domain/groups/families.ts and domain/contacts/closeness.ts); this only puts it into
// words, filters and sorts, apart from the pages so it can be unit tested.
import type { Component } from 'svelte';
import Building2 from '@lucide/svelte/icons/building-2';
import GraduationCap from '@lucide/svelte/icons/graduation-cap';
import Trophy from '@lucide/svelte/icons/trophy';
import UsersRound from '@lucide/svelte/icons/users-round';
import type { GroupPage, GroupPerson, GroupSummary } from '#contracts';
import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
import { ageOn, formatDayMonth, formatList, nextBirthday } from '#lib/ui/format.ts';
import { fold, fullName } from './people.ts';

const ICONS: Record<string, Component> = {
  company: Building2,
  school: GraduationCap,
  class: GraduationCap,
  team: Trophy
};

/** The icon for a group type (company, school, class, team …), people for the rest. */
export function groupIcon(type: string): Component {
  return ICONS[type] ?? UsersRound;
}

/** «Klasse», «Bedrift» …, or the type as it is if it has no word. */
export function typeLabel(type: string): string {
  const key = `groups.types.${type}`;
  return hasMessage(key) ? t(key) : type;
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** «Ella går her», «Du jobber her», «Ella og du er med»: your family in the group, in words. */
export function hereText(
  type: string,
  yours: readonly { first_name: string; is_self: boolean }[]
): string {
  if (yours.length === 0) return '';
  const names = yours.filter((p) => !p.is_self).map((p) => p.first_name);
  if (yours.some((p) => p.is_self)) names.push(t('groups.you'));
  const verb =
    type === 'class' || type === 'school' ? 'study' : type === 'company' ? 'work' : 'member';
  return capitalize(t(`groups.here.${verb}`, { names: formatList(names) }));
}

/** «22 medlemmer», «1 medlem». */
export function membersText(count: number): string {
  return count === 1 ? t('groups.list.memberOne') : t('groups.list.members', { count });
}

/** What GroupPicker gives back: a group that is there, or a name for a new one. */
export type PickedGroup = { group: GroupSummary } | { newName: string };

/**
 * The kinds of group that have an org number, an address and contact details (a company, an
 * association, a club); a class or a family has them behind «+ Legg til» in the sheet.
 */
export const ORGANISATION_TYPES: readonly string[] = ['company', 'association', 'club'];

/** The group and every group under it: never a place to move the group to. */
export function selfAndBelow(groups: readonly GroupSummary[], uuid: string): string[] {
  const children = new Map<string, string[]>();
  for (const g of groups) {
    if (!g.parent) continue;
    children.set(g.parent.uuid, [...(children.get(g.parent.uuid) ?? []), g.uuid]);
  }
  const found: string[] = [];
  const walk = (at: string) => {
    if (found.includes(at)) return;
    found.push(at);
    for (const child of children.get(at) ?? []) walk(child);
  };
  walk(uuid);
  return found;
}

// ── The group list ──────────────────────────────────────────────────────────

export type GroupShow = 'all' | 'yours' | 'following';
export const GROUP_SHOWS: readonly GroupShow[] = ['all', 'yours', 'following'];

export type GroupFilters = { q: string; show: GroupShow; type: string | null };

/** Filters from the URL (?q, ?show, ?type), with defaults for anything odd. */
export function groupFiltersFrom(params: Pick<URLSearchParams, 'get'>): GroupFilters {
  const show = params.get('show') as GroupShow;
  return {
    q: params.get('q') ?? '',
    show: GROUP_SHOWS.includes(show) ? show : 'all',
    type: params.get('type') || null
  };
}

/** The query string for filters, leaving defaults out so plain /groups stays plain. */
export function groupSearchFor(filters: Partial<GroupFilters>): string {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.show && filters.show !== 'all') params.set('show', filters.show);
  if (filters.type) params.set('type', filters.type);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** Everything a search looks at for one group, folded once. */
export function groupSearchText(g: GroupSummary): string {
  return fold(
    [g.name, ...g.path, typeLabel(g.type), g.description, ...g.yours.map((p) => p.first_name)]
      .filter(Boolean)
      .join(' ')
  );
}

const matches = (text: string, q: string) =>
  fold(q.trim())
    .split(/\s+/)
    .every((word) => text.includes(word));

function shown(g: GroupSummary, show: GroupShow): boolean {
  if (show === 'yours') return g.yours.length > 0;
  if (show === 'following') return g.is_followed;
  return true;
}

/** The groups that pass the search, the type and Alle / Dine / Følger. */
export function filterGroups(
  groups: readonly GroupSummary[],
  filters: GroupFilters,
  search: ReadonlyMap<string, string>
): GroupSummary[] {
  return groups.filter(
    (g) =>
      shown(g, filters.show) &&
      (!filters.type || g.type === filters.type) &&
      matches(search.get(g.uuid) ?? '', filters.q)
  );
}

/** How many each of Alle / Dine / Følger would show with the rest of the filters. */
export function countShows(
  groups: readonly GroupSummary[],
  filters: GroupFilters,
  search: ReadonlyMap<string, string>
): Record<GroupShow, number> {
  const rest = filterGroups(groups, { ...filters, show: 'all' }, search);
  return {
    all: rest.length,
    yours: rest.filter((g) => shown(g, 'yours')).length,
    following: rest.filter((g) => shown(g, 'following')).length
  };
}

/** The types that are in use, with how many groups of each, for the type filter. */
export function typeCounts(groups: readonly GroupSummary[]): { type: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const g of groups) counts.set(g.type, (counts.get(g.type) ?? 0) + 1);
  return [...counts]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => typeLabel(a.type).localeCompare(typeLabel(b.type), 'nb'));
}

/** The line under a group's name: «Lilleby skole · Klasse · 22 medlemmer». */
export function groupSub(g: GroupSummary): string {
  return [g.path.join(' › '), typeLabel(g.type), membersText(g.member_count)]
    .filter(Boolean)
    .join(' · ');
}

// ── The group page ──────────────────────────────────────────────────────────

/** Today as YYYY-MM-DD in local time (an end date). */
export function isoToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** «8 år · 2. april», «8 år», «2. april» or nothing. */
export function childLine(p: GroupPerson, now = new Date()): string {
  const parts: string[] = [];
  if (p.birth_year && !p.deceased) {
    parts.push(t('groups.page.age', { age: ageOn(p.birth_year, p.birth_month, p.birth_day, now) }));
  }
  if (p.birth_day && p.birth_month) {
    parts.push(formatDayMonth(new Date(2000, p.birth_month - 1, p.birth_day)));
  }
  return parts.join(' · ');
}

/** You, or someone in your family. */
export const isYours = (p: GroupPerson) => p.is_self || p.family;

export type FamilyCardView = {
  child: GroupPerson;
  parents: GroupPerson[];
  /** Your own family: shown first, and marked. */
  mine: boolean;
  /** The child's and the parents' names, folded, for «Finn barn eller forelder». */
  search: string;
};

/** The page's families as cards: yours first, then by the child's name. */
export function familyCards(page: GroupPage): FamilyCardView[] {
  if (!page.families) return [];
  const byUuid = new Map(page.people.map((p) => [p.uuid, p]));
  const cards: FamilyCardView[] = [];
  for (const f of page.families) {
    const child = byUuid.get(f.child);
    if (!child) continue;
    const parents = f.parents
      .map((uuid) => byUuid.get(uuid))
      .filter((p): p is GroupPerson => Boolean(p));
    cards.push({
      child,
      parents,
      mine: isYours(child) || parents.some(isYours),
      search: fold([child, ...parents].map(fullName).join(' '))
    });
  }
  return cards.sort(
    (a, b) =>
      Number(b.mine) - Number(a.mine) || fullName(a.child).localeCompare(fullName(b.child), 'nb')
  );
}

/** Cards whose child or parent matches the search. */
export function findFamilies(cards: readonly FamilyCardView[], q: string): FamilyCardView[] {
  return q.trim() ? cards.filter((c) => matches(c.search, q)) : [...cards];
}

/** Each parent's children in the group, by first name: «Forelder til Sofie». */
export function parentsOf(page: GroupPage): Map<string, string[]> {
  const byUuid = new Map(page.people.map((p) => [p.uuid, p]));
  const out = new Map<string, string[]>();
  for (const f of page.families ?? []) {
    const child = byUuid.get(f.child);
    if (!child) continue;
    for (const parent of f.parents) out.set(parent, [...(out.get(parent) ?? []), child.first_name]);
  }
  return out;
}

/** The line under someone in «Personer»: role, subgroup, whose parent they are. */
export function personLine(p: GroupPerson, children: readonly string[] = []): string {
  return [
    children.length ? t('groups.page.parentOf', { name: formatList(children) }) : '',
    p.member?.title ?? '',
    p.member?.group ? t('groups.page.inSubgroup', { group: p.member.group.name }) : ''
  ]
    .filter(Boolean)
    .join(' · ');
}

/** People in «Personer»: yours first, then by name. */
export function sortPeople(people: readonly GroupPerson[]): GroupPerson[] {
  return [...people].sort(
    (a, b) =>
      Number(isYours(b)) - Number(isYours(a)) || fullName(a).localeCompare(fullName(b), 'nb')
  );
}

/** When your family joined: the earliest start date among them, for «Fra august 2024». */
export function yoursSince(page: GroupPage): Date | null {
  const dates = page.people
    .filter((p) => isYours(p) && p.member?.start_date && !p.member.group)
    .map((p) => new Date(p.member?.start_date ?? ''))
    .filter((d) => !Number.isNaN(d.getTime()));
  if (dates.length === 0) return null;
  return new Date(Math.min(...dates.map((d) => d.getTime())));
}

export type Upcoming = {
  person: GroupPerson;
  date: Date;
  inDays: number;
  age: number | null;
};

/** How far ahead «Kommer» looks, and how many it shows. */
export const UPCOMING_DAYS = 60;
export const UPCOMING_MAX = 4;

/**
 * Birthdays coming up in the group: the children's when the group is about children,
 * otherwise the members'. Soonest first; «Kommer» shows a few, «Hendelser» the whole year.
 */
export function upcomingBirthdays(
  page: GroupPage,
  now = new Date(),
  days = UPCOMING_DAYS,
  max = UPCOMING_MAX
): Upcoming[] {
  const children = new Set(page.families?.map((f) => f.child) ?? []);
  const who = page.people.filter((p) => (page.families ? children.has(p.uuid) : p.member !== null));
  return who
    .flatMap((person) => {
      if (person.deceased || !person.birth_day || !person.birth_month) return [];
      const next = nextBirthday(person.birth_day, person.birth_month, person.birth_year, now);
      return next.inDays <= days ? [{ person, ...next }] : [];
    })
    .sort((a, b) => a.inDays - b.inDays || a.person.first_name.localeCompare(b.person.first_name))
    .slice(0, max);
}

/** «Noah fyller 8» or «Noah har bursdag». */
export function upcomingTitle(u: Upcoming): string {
  return u.age
    ? t('groups.page.turns', { name: u.person.first_name, age: u.age })
    : t('groups.page.birthday', { name: u.person.first_name });
}

/** «I dag», «I morgen», «Om 12 dager». */
export function inDaysText(days: number): string {
  if (days === 0) return t('groups.page.today');
  if (days === 1) return t('groups.page.tomorrow');
  return t('groups.page.inDays', { days });
}
