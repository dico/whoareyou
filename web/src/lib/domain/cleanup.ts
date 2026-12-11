// Opprydding: the words for what a change will do, so the question before it says exactly
// that («Slå sammen Kari Nordby (2 felt, 3 relasjoner, 5 innlegg) inn i Kari N. Nordby»),
// and which copy of an address is kept. Pure, so it can be tested without the page.
import type {
  AddressDuplicateGroup,
  ConsistencyIssue,
  DuplicateAddress,
  DuplicateGroup,
  DuplicatePostFile,
  DuplicatePostSide,
  DuplicateReason,
  GroupMergeArea,
  GroupMergeReport,
  MergeArea,
  MergeField,
  MergeReport,
  PostDuplicateDetail,
  PostDuplicateGroup,
  PostsMerged,
  SuggestionReason
} from '#contracts';
import { hasMessage, t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';
import { formatLongDate, formatShortDate } from '#lib/ui/format.ts';
import { fullName, relationLabel } from './people.ts';

export type CleanupTab = 'people' | 'addresses' | 'family' | 'relations' | 'posts' | 'groups';
export const CLEANUP_TABS: readonly CleanupTab[] = [
  'people',
  'addresses',
  'family',
  'relations',
  'posts',
  'groups'
];

export function tabFrom(value: string | null): CleanupTab {
  return CLEANUP_TABS.find((tab) => tab === value) ?? 'people';
}

/** «1 felt», «3 relasjoner». */
export function areaText(area: MergeArea, n: number): string {
  return n === 1 ? t(`cleanup.area.${area}.one`) : t(`cleanup.area.${area}.many`, { n });
}

/** «2 felt, 3 relasjoner og 5 innlegg». */
export function listText(parts: readonly string[]): string {
  if (parts.length < 2) return parts[0] ?? '';
  return t('cleanup.and', { list: parts.slice(0, -1).join(', '), last: parts.at(-1)! });
}

const fieldsText = (fields: readonly MergeField[]) =>
  listText(fields.map((f) => t(`cleanup.field.${f}`)));

/**
 * The two names as the merge sheet says them. Two people with the same name are told apart by
 * birth year, else by the picture, else by which is kept: «Kari Nordby (1990)».
 */
export type MergeNames = { keep: string; merge: string };
export function mergeNames(
  keep: {
    first_name: string;
    last_name: string | null;
    avatar: string | null;
    birth_year?: number | null;
  },
  merge: {
    first_name: string;
    last_name: string | null;
    avatar: string | null;
    birth_year?: number | null;
  }
): MergeNames {
  const names = { keep: fullName(keep), merge: fullName(merge) };
  if (names.keep !== names.merge) return names;
  const [k, m] =
    keep.birth_year && merge.birth_year && keep.birth_year !== merge.birth_year
      ? [String(keep.birth_year), String(merge.birth_year)]
      : Boolean(keep.avatar) !== Boolean(merge.avatar)
        ? [
            t(keep.avatar ? 'cleanup.merge.withPicture' : 'cleanup.merge.noPicture'),
            t(merge.avatar ? 'cleanup.merge.withPicture' : 'cleanup.merge.noPicture')
          ]
        : [t('cleanup.merge.kept'), t('cleanup.merge.other')];
  return { keep: `${names.keep} (${k})`, merge: `${names.merge} (${m})` };
}

/** The question: «Slå sammen Kari Nordby (2 felt, 3 relasjoner) inn i Kari N. Nordby?» */
export function mergeQuestion(report: MergeReport, given?: MergeNames): string {
  const names = given ?? { merge: fullName(report.merge), keep: fullName(report.keep) };
  const has = report.counts
    .filter((c) => c.moved + c.dropped > 0)
    .map((c) => areaText(c.area, c.moved + c.dropped));
  return has.length
    ? t('cleanup.merge.question', { ...names, what: has.join(', ') })
    : t('cleanup.merge.questionEmpty', names);
}

/** Each thing the merge does, one sentence each, in the order it matters. */
export function mergeDetails(report: MergeReport, given?: MergeNames): string[] {
  const keep = given?.keep ?? fullName(report.keep);
  const merge = given?.merge ?? fullName(report.merge);
  const moved = report.counts.filter((c) => c.moved).map((c) => areaText(c.area, c.moved));
  const dropped = report.counts.filter((c) => c.dropped).map((c) => areaText(c.area, c.dropped));
  const lines: string[] = [];
  if (moved.length) lines.push(t('cleanup.merge.moved', { keep, what: listText(moved) }));
  if (dropped.length) lines.push(t('cleanup.merge.dropped', { keep, what: listText(dropped) }));
  if (report.between === 1) lines.push(t('cleanup.merge.betweenOne'));
  else if (report.between > 1) lines.push(t('cleanup.merge.between', { n: report.between }));
  if (report.filled.length)
    lines.push(t('cleanup.merge.filled', { keep, fields: fieldsText(report.filled) }));
  if (report.differ.length)
    lines.push(t('cleanup.merge.differ', { keep, fields: fieldsText(report.differ) }));
  if (report.favorite) lines.push(t('cleanup.merge.favorite', { keep, merge }));
  if (report.sensitive) lines.push(t('cleanup.merge.sensitive', { keep, merge }));
  if (report.visibility) {
    lines.push(
      t('cleanup.merge.visibility', {
        keep,
        merge,
        keepVis: visibilityText(report.visibility.keep),
        mergeVis: visibilityText(report.visibility.merge)
      })
    );
  }
  if (report.forgotten) lines.push(t('cleanup.merge.forgotten', { merge, n: report.forgotten }));
  lines.push(t('cleanup.merge.bin', { merge }));
  return lines;
}

function visibilityText(value: string): string {
  const key = `visibility.${value}`;
  return hasMessage(key) ? t(key) : value;
}

export function reasonsText(reasons: readonly DuplicateReason[]): string {
  return [...new Set(reasons)].map((r) => t(`duplicates.reason.${r}`)).join(', ');
}

// ---- Addresses ----

export function addressLine(
  group: Pick<AddressDuplicateGroup, 'street' | 'postal_code' | 'city'>
): string {
  const town = [group.postal_code, group.city].filter(Boolean).join(' ');
  return [group.street, town].filter(Boolean).join(', ');
}

/** «Kopi 2 · på kartet: Anne Vik, Bjørn Vik (tidligere) og 1 du ikke ser». */
export function copyText(copy: DuplicateAddress, n: number): string {
  const where = copy.has_coords ? ` · ${t('cleanup.addresses.onMap')}` : '';
  const label = t('cleanup.addresses.copy', { n }) + where;
  const names = copy.contacts.map(
    (c) => fullName(c) + (c.moved_out_at ? ` (${t('cleanup.addresses.before')})` : '')
  );
  if (copy.others === 1) names.push(t('cleanup.addresses.othersOne'));
  else if (copy.others > 1) names.push(t('cleanup.addresses.others', { n: copy.others }));
  return `${label}: ${names.length ? listText(names) : t('cleanup.addresses.nobody')}`;
}

/** What merging a group does: the copy with a point on the map is kept, else the first (as v1). */
export function addressMergePlan(group: AddressDuplicateGroup) {
  const keep = group.addresses.find((a) => a.has_coords) ?? group.addresses[0];
  const rest = group.addresses.filter((a) => a.id !== keep.id);
  const there = new Set(keep.contacts.map((c) => c.uuid));
  const moved: string[] = [];
  const dropped: string[] = [];
  for (const copy of rest) {
    for (const c of copy.contacts) {
      if (there.has(c.uuid)) {
        if (!moved.includes(fullName(c))) dropped.push(fullName(c));
      } else {
        there.add(c.uuid);
        moved.push(fullName(c));
      }
    }
  }
  return {
    keep: keep.id,
    merge: rest.map((a) => a.id),
    keptOnMap: keep.has_coords,
    moved,
    dropped: [...new Set(dropped)],
    hidden: rest.reduce((n, a) => n + a.others, 0)
  };
}

/** The question before merging one group, and what it does. */
export function addressMergeQuestion(group: AddressDuplicateGroup): {
  title: string;
  text: string;
} {
  const plan = addressMergePlan(group);
  const lines = [t(plan.keptOnMap ? 'cleanup.addresses.keptOnMap' : 'cleanup.addresses.keptFirst')];
  if (plan.moved.length) lines.push(t('cleanup.addresses.moved', { names: listText(plan.moved) }));
  if (plan.dropped.length)
    lines.push(t('cleanup.addresses.dropped', { names: listText(plan.dropped) }));
  if (plan.hidden === 1) lines.push(t('cleanup.addresses.hiddenOne'));
  else if (plan.hidden > 1) lines.push(t('cleanup.addresses.hidden', { n: plan.hidden }));
  lines.push(
    plan.merge.length === 1
      ? t('cleanup.addresses.removedOne')
      : t('cleanup.addresses.removed', { n: plan.merge.length })
  );
  return {
    title: t('cleanup.addresses.question', {
      n: group.addresses.length,
      address: addressLine(group)
    }),
    text: lines.join(' ')
  };
}

/** The question before merging every group. */
export function allAddressesQuestion(groups: readonly AddressDuplicateGroup[]): {
  title: string;
  text: string;
} {
  const plans = groups.map(addressMergePlan);
  const copies = plans.reduce((n, p) => n + p.merge.length, 0);
  const links = plans.reduce((n, p) => n + p.moved.length + p.hidden, 0);
  return {
    title: t('cleanup.addresses.allQuestion', { n: groups.length }),
    text: t('cleanup.addresses.allText', { copies, links })
  };
}

// ---- The same post more than once ----

/** «1 kommentar», «4 kommentarer», or nothing for none: for lists of what there is. */
const amount = (n: number, one: MessageKey, many: MessageKey) =>
  n === 1 ? [t(one)] : n > 1 ? [t(many, { n })] : [];

/** «3 kopier · 2 like bilder · 4 kommentarer»: what a group holds. */
export function postGroupText(group: PostDuplicateGroup): string {
  const sum = (key: 'comments' | 'reactions') => group.posts.reduce((n, p) => n + p[key], 0);
  return [
    t('cleanup.posts.copies', { n: group.posts.length }),
    ...amount(group.same_media, 'cleanup.posts.sameMediaOne', 'cleanup.posts.sameMedia'),
    ...amount(sum('comments'), 'cleanup.posts.commentsOne', 'cleanup.posts.comments'),
    ...amount(sum('reactions'), 'cleanup.posts.reactionsOne', 'cleanup.posts.reactions')
  ].join(' · ');
}

/** «Skrevet av Kari Nordby · lagret 7. des. 2026»: who wrote a copy and when it was stored. */
export function copyByline(copy: Pick<DuplicatePostSide, 'author' | 'created_at'>): string {
  const stored = t('cleanup.posts.stored', { date: formatShortDate(copy.created_at) });
  return copy.author ? `${t('cleanup.posts.by', { name: copy.author })} · ${stored}` : stored;
}

/** «1 kommentar · 2 reaksjoner», or that there are none. */
export function copyResponses(copy: Pick<DuplicatePostSide, 'comments' | 'reactions'>): string {
  const parts = [
    ...amount(copy.comments.length, 'cleanup.posts.commentsOne', 'cleanup.posts.comments'),
    ...amount(copy.reactions, 'cleanup.posts.reactionsOne', 'cleanup.posts.reactions')
  ];
  return parts.length ? parts.join(' · ') : t('cleanup.posts.quiet');
}

/** «Likt bilde» when another copy has the same file, «Bare her» when none has. */
export function fileMark(file: Pick<DuplicatePostFile, 'same' | 'file_type'>): string {
  if (!file.same) return t('cleanup.posts.onlyHere');
  if (file.file_type.startsWith('image/')) return t('cleanup.posts.sameImage');
  if (file.file_type.startsWith('video/')) return t('cleanup.posts.sameVideo');
  return t('cleanup.posts.sameFile');
}

/**
 * What «Slå sammen» does with one group, a sentence each: copy 1 is kept; what moves over to
 * it; what it has already, so it goes to the bin with the copies; and the copies to the bin.
 */
export function postMergeLines(detail: Pick<PostDuplicateDetail, 'merge' | 'posts'>): string[] {
  const m = detail.merge;
  const moved = [
    ...m.added.map((p) => fullName(p)),
    ...amount(m.people - m.added.length, 'cleanup.posts.hiddenOne', 'cleanup.posts.hidden'),
    ...amount(m.media_moved, 'cleanup.posts.filesOne', 'cleanup.posts.files'),
    ...amount(m.comments_moved, 'cleanup.posts.commentsOne', 'cleanup.posts.comments'),
    ...amount(m.reactions_moved, 'cleanup.posts.reactionsOne', 'cleanup.posts.reactions')
  ];
  const same = [
    ...amount(m.media_same, 'cleanup.posts.filesOne', 'cleanup.posts.files'),
    ...amount(m.comments_same, 'cleanup.posts.commentsOne', 'cleanup.posts.comments'),
    ...amount(m.reactions_same, 'cleanup.posts.reactionsOne', 'cleanup.posts.reactions')
  ];
  const gone = detail.posts.slice(1).map((_, i) => String(i + 2));
  const lines = [t('cleanup.posts.planKeep')];
  if (moved.length) lines.push(t('cleanup.posts.planMoved', { what: listText(moved) }));
  if (same.length) {
    const key = gone.length === 1 ? 'cleanup.posts.planSameOne' : 'cleanup.posts.planSame';
    lines.push(t(key, { what: listText(same) }));
  }
  if (m.sensitive) lines.push(t('cleanup.posts.planSensitive'));
  lines.push(
    gone.length === 1
      ? t('cleanup.posts.planBinOne', { n: gone[0] ?? '2' })
      : t('cleanup.posts.planBin', { list: listText(gone) })
  );
  return lines;
}

/** The question before merging one group: the oldest copy is kept. */
export function postMergeQuestion(group: PostDuplicateGroup): { title: string; text: string } {
  const names = group.people.map((p) => fullName(p));
  const others = group.posts.length - 1;
  const lines = [
    names.length ? t('cleanup.posts.keptWith', { names: listText(names) }) : t('cleanup.posts.kept')
  ];
  lines.push(t('cleanup.posts.moved'));
  if (group.same_media === 1) lines.push(t('cleanup.posts.sameGoOne'));
  else if (group.same_media > 1) lines.push(t('cleanup.posts.sameGo', { n: group.same_media }));
  lines.push(others === 1 ? t('cleanup.posts.binOne') : t('cleanup.posts.bin', { n: others }));
  return {
    title: t('cleanup.posts.question', { n: group.posts.length }),
    text: lines.join(' ')
  };
}

/** The question before merging every group. */
export function allPostsQuestion(groups: readonly PostDuplicateGroup[]): {
  title: string;
  text: string;
} {
  const copies = groups.reduce((n, g) => n + g.posts.length - 1, 0);
  return {
    title: t('cleanup.posts.allQuestion', { n: groups.length }),
    text: t('cleanup.posts.allText', { copies })
  };
}

/** The toast after merging: «2 innlegg er slått sammen». */
export function postsMergedText(report: PostsMerged): string {
  return report.groups === 1
    ? t('cleanup.posts.doneOne')
    : t('cleanup.posts.done', { n: report.groups });
}

// ---- Groups with the same name ----

const counted = (n: number, key: 'members' | 'former' | 'subgroups' | 'posts' | 'dates') =>
  n === 1 ? t(`cleanup.groups.${key}.one`) : t(`cleanup.groups.${key}.many`, { n });

/**
 * What is in one of the two, to choose which stays: «12 medlemmer (3 tidligere) · 2
 * undergrupper · 40 innlegg · 1 dato», or «Ingen medlemmer eller innlegg».
 */
export function groupFacts(g: DuplicateGroup): string {
  const parts: string[] = [];
  if (g.member_count || g.former_count) {
    const former = g.former_count ? ` (${counted(g.former_count, 'former')})` : '';
    parts.push(counted(g.member_count, 'members') + former);
  }
  if (g.subgroup_count) parts.push(counted(g.subgroup_count, 'subgroups'));
  if (g.post_count) parts.push(counted(g.post_count, 'posts'));
  if (g.date_count) parts.push(counted(g.date_count, 'dates'));
  return parts.length ? parts.join(' · ') : t('cleanup.groups.empty');
}

/** Where it is, and when it was made: «Under Lilleby skole · laget 12. mars 2024». */
export function groupWhere(g: DuplicateGroup): string {
  const where = g.path.length
    ? t('cleanup.groups.under', { path: g.path.join(' › ') })
    : t('cleanup.groups.top');
  const made = g.created_at
    ? t('cleanup.groups.created', { date: formatLongDate(new Date(g.created_at)) })
    : '';
  return [where, made].filter(Boolean).join(' · ');
}

/** «2 medlemskap», «1 undergruppe». */
export function groupAreaText(area: GroupMergeArea, n: number): string {
  return n === 1 ? t(`cleanup.groupArea.${area}.one`) : t(`cleanup.groupArea.${area}.many`, { n });
}

/** The question: «Slå sammen «FOTBALLAGET» (2 medlemskap, 1 innlegg) inn i «Fotballaget»?» */
export function groupMergeQuestion(report: GroupMergeReport): string {
  const names = { merge: report.merge.name, keep: report.keep.name };
  // A membership joined with one in the group that stays is one of those it had too
  const total = (c: GroupMergeReport['counts'][number]) =>
    c.moved + c.dropped + (c.area === 'members' ? report.joined : 0);
  const counts = report.counts.some((c) => c.area === 'members')
    ? report.counts
    : [{ area: 'members' as const, moved: 0, dropped: 0 }, ...report.counts];
  const has = counts.filter((c) => total(c) > 0).map((c) => groupAreaText(c.area, total(c)));
  return has.length
    ? t('cleanup.groupMerge.question', { ...names, what: has.join(', ') })
    : t('cleanup.groupMerge.questionEmpty', names);
}

/** Each thing the merge does, one sentence each. */
export function groupMergeDetails(report: GroupMergeReport): string[] {
  const moved = report.counts.filter((c) => c.moved).map((c) => groupAreaText(c.area, c.moved));
  const dropped = report.counts
    .filter((c) => c.dropped)
    .map((c) => groupAreaText(c.area, c.dropped));
  const fields = (list: readonly string[]) =>
    listText(list.map((f) => t(`cleanup.groupField.${f}` as MessageKey)));
  const lines: string[] = [];
  if (moved.length) lines.push(t('cleanup.groupMerge.moved', { what: listText(moved) }));
  if (report.joined === 1) lines.push(t('cleanup.groupMerge.joinedOne'));
  else if (report.joined > 1) lines.push(t('cleanup.groupMerge.joined', { n: report.joined }));
  if (dropped.length) lines.push(t('cleanup.groupMerge.dropped', { what: listText(dropped) }));
  if (report.filled.length)
    lines.push(t('cleanup.groupMerge.filled', { fields: fields(report.filled) }));
  if (report.differ.length)
    lines.push(t('cleanup.groupMerge.differ', { fields: fields(report.differ) }));
  if (report.notes_joined) lines.push(t('cleanup.groupMerge.notes'));
  if (report.followed) lines.push(t('cleanup.groupMerge.followed'));
  lines.push(t('cleanup.groupMerge.deleted', { merge: report.merge.name }));
  return lines;
}

// ---- Relationships ----

/** «besteforelder»: a relationship type as a word in a sentence. */
export function typeWord(type: string): string {
  return relationLabel(type).toLowerCase();
}

/** «Mor Lie er besteforelder til Sonja Lie». */
export function relationSentence(
  a: { first_name: string; last_name: string | null },
  type: string,
  b: typeof a
) {
  return t('cleanup.relation', { a: fullName(a), type: typeWord(type), b: fullName(b) });
}

/** Why a family link is suggested: v1's words (relationships.reason.*, in camelCase). */
export function suggestionReason(reason: SuggestionReason): string {
  const key = reason.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
  return hasMessage(`relationships.reason.${key}`)
    ? t(`relationships.reason.${key}` as MessageKey)
    : reason;
}

/** Why an issue is one, in words. */
export function issueReason(issue: ConsistencyIssue): string {
  if (issue.type === 'self') return t('consistency.reasons.self');
  if (issue.type === 'duplicate') return t('consistency.reasons.duplicate');
  if (issue.type === 'age') {
    const years = (p: ConsistencyIssue['contact1']) => (p.birth_year ? ` (${p.birth_year})` : '');
    return t('cleanup.relations.age', {
      a: fullName(issue.contact1) + years(issue.contact1),
      b: fullName(issue.contact2) + years(issue.contact2)
    });
  }
  if ((issue.reason ?? 'generation') === 'generation' && issue.severity === 'low')
    return t('cleanup.relations.oneAgainstOne');
  return t(`consistency.reasons.${issue.reason ?? 'generation'}`);
}
