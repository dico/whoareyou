// What you can do with a post once it is shared, apart from the components so it can be unit
// tested: the composer's form filled from a post (edit mode), who sees it as a menu (the
// composer's chip and the card's ⋯), only what changed when saving, and a «?post=» link
// (notifications, search) as the post to show first.
import type { Component } from 'svelte';
import Globe from '@lucide/svelte/icons/globe';
import House from '@lucide/svelte/icons/house';
import Lock from '@lucide/svelte/icons/lock';
import UsersRound from '@lucide/svelte/icons/users-round';
import type { LinkPreview, PostVisibility, TimelinePost } from '#contracts';
import { t } from '#lib/i18n/i18n.svelte.ts';
import type { MenuItem } from '#lib/ui/menu.ts';
import { isoToday } from './groups.ts';
import { parseBody, type Mention } from './posts.ts';

// ── Who sees it ─────────────────────────────────────────────────────────────

export type Audience =
  | { visibility: Exclude<PostVisibility, 'circle'> }
  | { visibility: 'circle'; circle: { uuid: string; name: string } };

/** Everyone (and portal guests), the family, or only you (v1's picker); circles come after. */
export const LEVELS = [
  { visibility: 'shared', icon: Globe, label: 'visibility.shared', hint: 'visibility.sharedHint' },
  { visibility: 'family', icon: House, label: 'visibility.family', hint: 'visibility.familyHint' },
  { visibility: 'private', icon: Lock, label: 'visibility.private', hint: 'visibility.privateHint' }
] as const;

/** Who sees a post now. A circle that is not known (any more) counts as the family. */
export function audienceOf(post: Pick<TimelinePost, 'visibility' | 'circle'>): Audience {
  if (post.visibility === 'circle') {
    return post.circle ? { visibility: 'circle', circle: post.circle } : { visibility: 'family' };
  }
  return { visibility: post.visibility };
}

export const sameAudience = (a: Audience, b: Audience) =>
  a.visibility === b.visibility &&
  (a.visibility !== 'circle' || (b.visibility === 'circle' && a.circle.uuid === b.circle.uuid));

/** The label and icon for who sees it («Alle», «Familie», «Bare meg», the circle's name). */
export function audienceShown(a: Audience): { label: string; icon: Component } {
  if (a.visibility === 'circle') return { label: a.circle.name, icon: UsersRound };
  const level = LEVELS.find((l) => l.visibility === a.visibility) ?? LEVELS[0];
  return { label: t(level.label), icon: level.icon };
}

/** The choices as menu items, the one in use marked; a heading before the circles. */
export function audienceItems(
  now: Audience,
  circles: readonly { uuid: string; name: string }[],
  pick: (a: Audience) => void
): MenuItem[] {
  return [
    ...LEVELS.map((level) => ({
      label: t(level.label),
      hint: t(level.hint),
      icon: level.icon,
      selected: now.visibility === level.visibility,
      onselect: () => pick({ visibility: level.visibility })
    })),
    ...(circles.length ? [{ heading: t('visibility.circles') }] : []),
    ...circles.map((circle) => ({
      label: circle.name,
      hint: t('visibility.circleHint', { name: circle.name }),
      icon: UsersRound,
      selected: now.visibility === 'circle' && now.circle.uuid === circle.uuid,
      onselect: () =>
        pick({ visibility: 'circle', circle: { uuid: circle.uuid, name: circle.name } })
    }))
  ];
}

/** As PUT /api/posts/:uuid takes it. */
export function audienceChange(a: Audience): { visibility: PostVisibility; circle_uuid?: string } {
  return a.visibility === 'circle'
    ? { visibility: 'circle', circle_uuid: a.circle.uuid }
    : { visibility: a.visibility };
}

// ── The composer filled from a post ─────────────────────────────────────────

/** The text as it is written in the composer: «@Ola» for @[uuid:Ola], with who that is. */
export function fromMarkup(body: string): { text: string; mentions: Mention[] } {
  let text = '';
  const mentions: Mention[] = [];
  for (const part of parseBody(body)) {
    if ('uuid' in part) {
      text += `@${part.name}`;
      if (!mentions.some((m) => m.uuid === part.uuid)) {
        mentions.push({ uuid: part.uuid, name: part.name });
      }
    } else {
      text += part.text;
    }
  }
  return { text, mentions };
}

/** The post's day (YYYY-MM-DD, local time); '' for today, as the composer has it. */
export function dayOfPost(postDate: string, now = new Date()): string {
  const day = isoToday(new Date(postDate));
  return day === isoToday(now) ? '' : day;
}

/** Tagged people who are not named in the text: the composer's chips. */
export function tagsOf(
  people: readonly { uuid: string; first_name: string; last_name: string | null }[],
  mentions: readonly Mention[]
): Mention[] {
  return people
    .filter((p) => !mentions.some((m) => m.uuid === p.uuid))
    .map((p) => ({ uuid: p.uuid, name: [p.first_name, p.last_name].filter(Boolean).join(' ') }));
}

/** The same uuids, in any order. */
export const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/**
 * The link card to save: the one on the post until the text has another link or the card is
 * taken away; then the one found for the new link (or none). Undefined when it is unchanged.
 */
export function linkChange(
  before: LinkPreview | null,
  after: LinkPreview | null
): LinkPreview | null | undefined {
  return (before?.url ?? null) === (after?.url ?? null) ? undefined : after;
}

// ── «?post=» ────────────────────────────────────────────────────────────────

/**
 * Where a post is in the list: where it is, or not loaded (far down, or left out by «Nære»),
 * so it is shown on its own first.
 */
export function focusPlace(
  focus: string | null,
  loaded: readonly { uuid: string }[]
): 'none' | 'inList' | 'first' {
  if (!focus) return 'none';
  return loaded.some((p) => p.uuid === focus) ? 'inList' : 'first';
}
