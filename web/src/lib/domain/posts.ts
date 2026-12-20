// Posts in words, apart from the components so it can be unit tested: v1's mention markup
// (@[uuid:Name]), the composer's people and day, the line over a post («Kari med Jonas og
// Ella»), titles for memories, the year groups on Minner, and «Snart» in words. Closeness
// comes from the backend.
import type {
  DirectoryPerson,
  GroupMemberOverTime,
  MemberSpan,
  MemoryPost,
  PostGroup,
  PostPerson,
  TimelinePost,
  UpcomingItem
} from '#contracts';
import { t } from '#lib/i18n/i18n.svelte.ts';
import {
  daysBetween,
  formatDayMonth,
  formatList,
  formatLongDate,
  formatMonthShort,
  formatWeekday,
  parseDay
} from '#lib/ui/format.ts';
import { fold, fullName } from './people.ts';

// ── Mentions ────────────────────────────────────────────────────────────────

const MENTION = /@\[([0-9a-zA-Z-]{2,}):([^\]]+)\]/g;

export type BodyPart = { text: string } | { uuid: string; name: string };

/** 'Hei @[u1:Ella]!' → [{ text: 'Hei ' }, { uuid: 'u1', name: 'Ella' }, { text: '!' }] */
export function parseBody(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let last = 0;
  for (const m of body.matchAll(MENTION)) {
    if (m.index > last) parts.push({ text: body.slice(last, m.index) });
    parts.push({ uuid: m[1] ?? '', name: m[2] ?? '' });
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  return parts;
}

/** The text as people read it: mentions become names. */
export function plainText(body: string): string {
  return body.replace(MENTION, (_m, _uuid: string, name: string) => name);
}

export type Mention = { uuid: string; name: string };

/** One comment as CommentThread shows it (a member's under a post, or the portal's). */
export type CommentView = {
  id: number;
  body: string;
  created_at: string;
  /** The name shown. */
  name: string;
  avatar: string | null;
  /** Where the name links (the person's page), when it is someone. */
  href?: string | null;
  canDelete: boolean;
};

/**
 * The composer's text with v1's markup: every «@Name» of someone picked becomes
 * @[uuid:Name]. Longer names first, so «@Ella Marie» wins over «@Ella».
 */
export function toMarkup(text: string, mentions: readonly Mention[]): string {
  const sorted = [...mentions].sort((a, b) => b.name.length - a.name.length);
  let out = text;
  for (const m of sorted) {
    const escaped = m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(
      new RegExp(`(^|[^\\p{L}\\p{N}\\[])@${escaped}(?![\\p{L}\\p{N}])`, 'gu'),
      (_all, before: string) => `${before}@[${m.uuid}:${m.name}]`
    );
  }
  return out;
}

/** Picked people still named in the text (one removed from the text is no longer tagged). */
export function mentionsIn(text: string, mentions: readonly Mention[]): Mention[] {
  const markup = toMarkup(text, mentions);
  const named = new Set<string>();
  for (const part of parseBody(markup)) if ('uuid' in part) named.add(part.uuid);
  const kept = new Map<string, Mention>();
  for (const m of mentions) if (named.has(m.uuid) && !kept.has(m.uuid)) kept.set(m.uuid, m);
  return [...kept.values()];
}

/** The «@jo» being typed just before the caret, if any. */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const m = /(?:^|\s)@([\p{L}\p{N}-]{0,30})$/u.exec(text.slice(0, caret));
  if (!m) return null;
  const query = m[1] ?? '';
  return { start: caret - query.length - 1, query };
}

/** Days for how much you tag someone to fall by half. */
const TAG_HALF_LIFE = 60;

/** How much you tag someone: each post counts, fading as the newest one gets older. */
function tagWeight(p: DirectoryPerson, now: number): number {
  const count = p.tagged_by_me ?? 0;
  if (!count || !p.tagged_by_me_at) return count;
  const days = Math.max(0, (now - Date.parse(p.tagged_by_me_at)) / 86_400_000);
  return count * 0.5 ** (days / TAG_HALF_LIFE);
}

/** 0 whom you have tagged, 1 your household and closest family, 2 «Nære» and «Følg», 3 the rest. */
const nearness = (p: DirectoryPerson) =>
  p.tagged_by_me ? 0 : p.inner ? 1 : p.family || p.followed ? 2 : 3;

/**
 * People to suggest for «@query». Whose first name starts with it comes before whose other
 * names do (a last name, a nickname, «Lisbeth» in «Anne Lisbeth»). Then whom you tag most and
 * latest, your household and closest family, those in «Nære» and «Følg», and the rest by name.
 */
export function suggestPeople(
  people: readonly DirectoryPerson[],
  query: string,
  max = 6,
  now = Date.now()
): DirectoryPerson[] {
  const words = (name: string | null) =>
    fold(name ?? '')
      .split(/[\s-]+/)
      .filter(Boolean);
  // «roger k» finds Roger Karlsen: each word typed starts one of the names.
  const terms = words(query);
  /** 0 the first name starts with it, 1 another name does, null no match. */
  const match = (p: DirectoryPerson): number | null => {
    if (!terms.length) return 0;
    const names = [...words(p.first_name), ...words(p.last_name), ...words(p.nickname)];
    if (!terms.every((term) => names.some((w) => w.startsWith(term)))) return null;
    return fold(p.first_name).startsWith(terms[0]) ? 0 : 1;
  };
  return people
    .filter((p) => !p.deceased_date)
    .flatMap((p) => {
      const how = match(p);
      return how === null ? [] : [{ p, how, near: nearness(p), weight: tagWeight(p, now) }];
    })
    .sort(
      (a, b) =>
        a.how - b.how ||
        a.near - b.near ||
        b.weight - a.weight ||
        fullName(a.p).localeCompare(fullName(b.p), 'nb')
    )
    .slice(0, max)
    .map(({ p }) => p);
}

/** A group the composer can tag (the directory's groups). */
export type TaggableGroup = { uuid: string; name: string; type: string; logo?: string | null };

/**
 * Groups to suggest for «@query»: a word of the name starts with it, followed groups first.
 * Nothing for an empty query, so «@» alone still lists people.
 */
export function suggestGroups<G extends TaggableGroup & { is_followed?: boolean }>(
  groups: readonly G[],
  query: string,
  max = 3
): G[] {
  const q = fold(query.trim());
  if (!q) return [];
  return groups
    .filter((g) =>
      fold(g.name)
        .split(/[\s\-–/]+/)
        .some((w) => w.startsWith(q))
    )
    .sort(
      (a, b) =>
        Number(b.is_followed ?? false) - Number(a.is_followed ?? false) ||
        a.name.localeCompare(b.name, 'nb')
    )
    .slice(0, max);
}

// ── The composer ────────────────────────────────────────────────────────────

/** Where the composer starts: the text, the photos («Bilder») or the place. */
export type ComposerStart = 'text' | 'photos' | 'place';

/**
 * The people on a new post: those named with @ and those tagged, once each, without the
 * person it is about (that is `about_contact_uuid`).
 */
export function peopleOnPost(
  named: readonly Mention[],
  tagged: readonly Mention[],
  about?: string
): Mention[] {
  const out = new Map<string, Mention>();
  for (const m of [...named, ...tagged]) {
    if (m.uuid !== about && !out.has(m.uuid)) out.set(m.uuid, m);
  }
  return [...out.values()];
}

/**
 * Why «Merk alle» leaves out someone listed under «Merk medlemmer» for the post's day: they
 * had died, were not born yet, or joined the group later.
 */
export type NotThen = { why: 'died' | 'born' | 'joined'; year: number };

export type TaggableMember = GroupMemberOverTime & { notThen: NotThen | null };

const yearOf = (ymd: string) => Number(ymd.slice(0, 4));

/** Born after `day`, as far as the birthday is known. */
function bornAfter(p: GroupMemberOverTime, day: string): boolean {
  if (!p.birth_year) return false;
  const year = yearOf(day);
  if (p.birth_year !== year) return p.birth_year > year;
  if (!p.birth_month) return false;
  const born = `${p.birth_year}-${String(p.birth_month).padStart(2, '0')}-${String(p.birth_day ?? 1).padStart(2, '0')}`;
  return born > day;
}

/**
 * Who «Merk medlemmer» lists for a post on `day` (YYYY-MM-DD), here and in subgroups, not
 * you: those who were in the group that day (by the memberships' dates; one without dates is
 * any time), and today's members. `notThen` says why «Merk alle» leaves someone out: they had
 * died by then, were not born, or joined later. Each can still be tagged on their own.
 */
export function membersOn(
  history: readonly GroupMemberOverTime[],
  day: string,
  today: string = day
): TaggableMember[] {
  const covers = (s: MemberSpan) => (!s.start || s.start <= day) && (!s.end || s.end >= day);
  const current = (s: MemberSpan) => !s.end || s.end >= today;
  const out: TaggableMember[] = [];
  for (const p of history) {
    if (p.is_self) continue;
    const then = p.spans.some(covers);
    if (!then && !p.spans.some(current)) continue;
    let notThen: NotThen | null = null;
    if (p.deceased_date && p.deceased_date < day) {
      notThen = { why: 'died', year: yearOf(p.deceased_date) };
    } else if (bornAfter(p, day)) {
      notThen = { why: 'born', year: p.birth_year! };
    } else if (!then) {
      const start = p.spans
        .filter((s) => current(s) && s.start && s.start > day)
        .map((s) => s.start!)
        .sort()[0];
      notThen = { why: 'joined', year: start ? yearOf(start) : yearOf(today) };
    }
    out.push({ ...p, notThen });
  }
  return out;
}

/**
 * Who «Merk alle» tags: the members who were in the group and alive on the post's day, not
 * sensitive people (tagging one makes the whole post sensitive, so v1 left them out too).
 */
export function everyoneToTag(members: readonly TaggableMember[]): TaggableMember[] {
  return members.filter((p) => !p.sensitive && !p.notThen);
}

/** «† 2019», «født 2021», «fra 2021»: why «Merk alle» left someone out. */
export function notThenText(notThen: NotThen | null): string {
  if (!notThen) return '';
  return t(`timeline.composer.notThen.${notThen.why}`, { year: notThen.year });
}

/** The day on the composer's chip: «I dag», «I går», «28. nov.», or with the year. */
export function dayLabel(day: string | null, now = new Date()): string {
  if (!day) return t('timeline.composer.today');
  const date = parseDay(day);
  const ago = daysBetween(date, now);
  if (ago === 0) return t('timeline.composer.today');
  if (ago === 1) return t('timeline.composer.yesterday');
  return date.getFullYear() === now.getFullYear() ? formatDayMonth(date) : formatLongDate(date);
}

// ── The line over a post ────────────────────────────────────────────────────

/** Close people by first name, others by full name (as in the drafts). */
export function nameOf(p: PostPerson): string {
  return p.close ? p.first_name : fullName(p);
}

export type Headline = {
  author: string | null;
  /** «med», «om» or «nevnte», between the author and the people. */
  joiner: 'with' | 'about' | 'mentioned' | null;
  people: PostPerson[];
  /** Tagged groups, named after the people («Robert med Ella og FOSEN UTVIKLING AS»). */
  groups: PostGroup[];
};

/**
 * «Kari med Jonas og Ella» (close people tagged), «Ola nevnte Marte Haugen» (someone
 * else tagged), «Kari om Kjetil Ås» (a post about someone), «Robert med FOSEN UTVIKLING
 * AS» (a group tagged: the group, not its members).
 */
export function headline(
  post: Pick<TimelinePost, 'author' | 'about' | 'people'> & { groups?: readonly PostGroup[] }
): Headline {
  const author = post.author
    ? post.author.uuid
      ? (post.author.name.split(' ')[0] ?? post.author.name)
      : post.author.name
    : null;
  const groups = [...(post.groups ?? [])];
  if (post.about) return { author, joiner: 'about', people: [post.about, ...post.people], groups };
  if (post.people.length) {
    return {
      author,
      joiner: post.people.every((p) => p.close) ? 'with' : 'mentioned',
      people: post.people,
      groups
    };
  }
  return { author, joiner: groups.length ? 'with' : null, people: [], groups };
}

// ── Photos ──────────────────────────────────────────────────────────────────

export const isImage = (m: { file_type: string }) => m.file_type.startsWith('image/');

export const isVideo = (m: { file_type: string }) => m.file_type.startsWith('video/');

type Media = {
  file_type: string;
  file_path: string;
  medium_path: string | null;
  thumbnail_path: string | null;
};

/**
 * A photo at a size for showing it larger than a small square: the medium version (800 px),
 * else the full one. Never the thumbnail, a 200 px square crop that is blurry and cut off
 * when stretched (photos from before migration 078 and the imports have no medium version).
 */
export function displayPathOf(m: Media): string {
  return m.medium_path ?? m.file_path;
}

/**
 * The first photo of a post (a path for mediaUrl), or null: `card` size for tiles and cards,
 * `full` for a large one (the «Dagens minne» picture). A video without a photo gives its poster.
 */
export function coverOf(
  post: { media: readonly Media[] },
  size: 'card' | 'full' = 'card'
): string | null {
  const image = post.media.find(isImage);
  if (image) return size === 'full' ? image.file_path : displayPathOf(image);
  const video = post.media.find((v) => isVideo(v) && (v.medium_path ?? v.thumbnail_path));
  return video ? (video.medium_path ?? video.thumbnail_path) : null;
}

/**
 * The first video of a post that has no photo (a path for mediaUrl), or null: shown as its first
 * frame with a play icon where a photo would be. A video with a poster uses that as the cover.
 */
export function coverVideoOf(post: { media: readonly Media[] }): string | null {
  if (post.media.some(isImage)) return null;
  const m = post.media.find(isVideo);
  return m && !(m.medium_path ?? m.thumbnail_path) ? m.file_path : null;
}

/** How many photos a post has. */
export const photoCount = (post: { media: readonly Media[] }) => post.media.filter(isImage).length;

// ── Documents ───────────────────────────────────────────────────────────────

/** What «Legg ved dokument» offers (v1's list; routes/uploads.js checks the type again). */
export const DOCUMENT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv';
const DOCUMENT_NAME = /\.(pdf|docx?|xlsx?|txt|csv)$/i;

const isMedia = (type: string) => type.startsWith('image/') || type.startsWith('video/');

/** A file on a post that is not a photo or a video: a PDF, a spreadsheet. */
export const isDocument = (m: { file_type: string }) => !isMedia(m.file_type);

/**
 * Picked or dropped files sorted for the composer: photos and videos, documents, and the
 * ones that cannot go on a post (another kind, or empty, which v1 skipped too).
 */
export function sortFiles(files: readonly File[]): {
  photos: File[];
  documents: File[];
  refused: File[];
} {
  const out = { photos: [] as File[], documents: [] as File[], refused: [] as File[] };
  for (const file of files) {
    if (!file.size) out.refused.push(file);
    else if (isMedia(file.type)) out.photos.push(file);
    else if (DOCUMENT_NAME.test(file.name)) out.documents.push(file);
    else out.refused.push(file);
  }
  return out;
}

export type DocumentKind = 'text' | 'sheet' | 'file';

/** A file's name on a post: the name it had, or the end of its path. */
export const fileName = (m: { file_path: string; original_name: string | null }) =>
  m.original_name ?? m.file_path.split('/').pop() ?? m.file_path;

/** A document as a row: the kind in capitals («PDF») and which icon. */
export function documentOf(name: string): { ext: string; kind: DocumentKind } {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  const kind = /^(xlsx?|csv)$/.test(ext)
    ? 'sheet'
    : /^(pdf|docx?|txt)$/.test(ext)
      ? 'text'
      : 'file';
  return { ext: ext.toUpperCase(), kind };
}

// ── Links ───────────────────────────────────────────────────────────────────

const URL_IN_TEXT = /https?:\/\/[^\s<>"]+/i;

/**
 * The first web address in the text, for the composer's link card (v1 took the first too).
 * Punctuation after it is the sentence's, and so is a closing bracket it did not open.
 */
export function firstUrl(text: string): string | null {
  const found = URL_IN_TEXT.exec(text)?.[0];
  if (!found) return null;
  let url = found.replace(/[.,;:!?'"»”)]+$/u, (tail) =>
    found.includes('(') && tail.startsWith(')') ? ')' : ''
  );
  if (!/^https?:\/\/[^/?#]+\.[^/?#]/i.test(url)) url = '';
  return url || null;
}

/** The site a link card names: what the page calls itself, or its host without «www.». */
export function siteOf(link: { url: string; site_name: string | null }): string {
  if (link.site_name) return link.site_name;
  try {
    return new URL(link.url).hostname.replace(/^www\./, '');
  } catch {
    return link.url;
  }
}

// ── Memories ────────────────────────────────────────────────────────────────

const TITLE_MAX = 70;

/** The text and its first sentence or line (which starts the text), or null without text. */
function firstSentence(body: string): { text: string; sentence: string } | null {
  const text = plainText(body).trim();
  if (!text) return null;
  const line = (text.split('\n')[0] ?? text).trim();
  return { text, sentence: /^(.+?[.!?])(\s|$)/.exec(line)?.[1] ?? line };
}

/** First sentence or line, without a closing full stop, for a memory's title; null without text. */
export function titleOf(body: string): string | null {
  const first = firstSentence(body);
  if (!first) return null;
  const { sentence } = first;
  if (sentence.length > TITLE_MAX) return `${sentence.slice(0, TITLE_MAX - 1).trimEnd()}…`;
  return sentence.replace(/(?<!\.)\.$/, '');
}

/** What comes after the title. */
export function restOf(body: string): string {
  const first = firstSentence(body);
  if (!first) return '';
  // A title cut short: the whole text follows
  if (first.sentence.length > TITLE_MAX) return first.text;
  return first.text.slice(first.sentence.length).trim();
}

/** Everyone on a memory, the person it is about first. */
export function peopleOf(post: Pick<TimelinePost, 'about' | 'people'>): PostPerson[] {
  return post.about ? [post.about, ...post.people] : post.people;
}

/**
 * Who is on a memory, for «Jonas, Leif og deg»: the people on it other than you, and
 * whether you are on it or wrote it.
 */
export function whoOn(
  post: Pick<TimelinePost, 'about' | 'people' | 'author'>,
  selfUuid: string | null
): { people: PostPerson[]; you: boolean } {
  const all = peopleOf(post);
  const people = all.filter((p) => p.uuid !== selfUuid);
  const you = selfUuid !== null && (people.length < all.length || post.author?.uuid === selfUuid);
  return { people, you };
}

export type YearGroup = {
  /** The heading: «2025», or «2022 og eldre» for the rest. */
  year: number;
  older: boolean;
  /** Years ago, for single years. */
  ago: number | null;
  posts: MemoryPost[];
};

/** The three newest years on their own, the rest together as «YYYY og eldre». */
export function groupByYear(posts: readonly MemoryPost[], single = 3): YearGroup[] {
  const groups: YearGroup[] = [];
  for (const post of posts) {
    const year = new Date(post.post_date).getFullYear();
    const last = groups[groups.length - 1];
    if (last && (last.year === year || last.older)) {
      last.posts.push(post);
    } else if (groups.length < single) {
      groups.push({ year, older: false, ago: post.years_ago, posts: [post] });
    } else {
      groups.push({ year, older: true, ago: null, posts: [post] });
    }
  }
  return groups;
}

// ── «Snart» ─────────────────────────────────────────────────────────────────

/** A YYYY-MM-DD day at local midnight. */
export function dayDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** «i dag», «i morgen», «på lørdag» (within a week), «om 9 dager». */
export function whenFrom(day: string, now = new Date()): string {
  const date = dayDate(day);
  const days = daysBetween(now, date);
  if (days === -1) return t('home.soon.yesterday');
  if (days < 0) return t('home.soon.daysAgo', { days: -days });
  if (days === 0) return t('home.soon.today');
  if (days === 1) return t('home.soon.tomorrow');
  if (days < 7) return t('home.soon.onDay', { day: formatWeekday(date) });
  return t('home.soon.inDays', { days });
}

/** The day as on the card: «5» and «des». */
export function dayParts(day: string): { day: number; month: string } {
  const date = dayDate(day);
  return { day: date.getDate(), month: formatMonthShort(date) };
}

/** The big line on a «Snart» card; a day that has been says «fylte» (Kommer's «Nylig»). */
export function soonTitle(item: UpcomingItem, now = new Date()): string {
  switch (item.kind) {
    case 'birthday': {
      const past = daysBetween(now, dayDate(item.date)) < 0;
      if (item.age === null)
        return t(past ? 'home.soon.hadBirthday' : 'home.soon.birthday', {
          name: item.person.first_name
        });
      return t(past ? 'home.soon.turned' : 'home.soon.turns', {
        name: item.person.first_name,
        age: item.age
      });
    }
    case 'anniversary':
      return t('home.soon.anniversary', {
        names: formatList(
          item.with ? [item.person.first_name, item.with.first_name] : [item.person.first_name]
        ),
        years: item.years
      });
    case 'gift_event':
      return item.event.name;
    case 'group_date':
      return item.event.title;
  }
}

// ── Greeting ────────────────────────────────────────────────────────────────

/** God morgen / formiddag / ettermiddag / kveld, by the hour. */
export function greeting(name: string, now = new Date()): string {
  const h = now.getHours();
  const key =
    h < 5
      ? 'home.greeting.night'
      : h < 10
        ? 'home.greeting.morning'
        : h < 12
          ? 'home.greeting.forenoon'
          : h < 18
            ? 'home.greeting.afternoon'
            : 'home.greeting.evening';
  return name ? t('home.greeting.named', { greeting: t(key), name }) : t(key);
}
