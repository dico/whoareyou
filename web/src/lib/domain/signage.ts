// Infoskjerm: what the TV screen shows, as v1's viewer did (frontend/js/signage.js), and the
// words for the screens in Innstillinger. Apart from the pages so it can be unit tested.
import type {
  SignageConfig,
  SignageFeed,
  SignageImage,
  SignagePost,
  SignageScreen
} from '#contracts';
import { hasMessage, intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
import { formatAgoInline, formatList } from '#lib/ui/format.ts';
import { plainText } from './posts.ts';
import { countryName, splitList } from './system.ts';

/** Milliseconds per picture (slideshow) or between card swaps (feed). */
export function intervalMs(config: Pick<SignageConfig, 'slide_interval'>): number {
  return (config.slide_interval || 15) * 1000;
}

/**
 * The slideshow's slides: the posts with pictures. With «Bytt mellom bilder» each picture
 * of a post is a slide of its own.
 */
export function slidesOf(posts: readonly SignagePost[], config: SignageConfig): SignagePost[] {
  const withPictures = posts.filter((p) => p.images.length);
  if (config.multi_image !== 'rotate') return withPictures;
  return withPictures.flatMap((p) =>
    p.images.length === 1 ? [p] : p.images.map((image) => ({ ...p, images: [image] }))
  );
}

/** The pictures shown together: one, or up to 4 in a collage. */
export function picturesOf(post: SignagePost, config: SignageConfig): SignageImage[] {
  return post.images.slice(0, config.multi_image === 'collage' ? 4 : 1);
}

/** The feed's cards: posts with a picture, or with a text the screen shows. */
export function cardsOf(posts: readonly SignagePost[], config: SignageConfig): SignagePost[] {
  return posts.filter((p) => p.images.length || (config.show_body && p.body?.trim()));
}

/** Cards on screen at once: the screen's number, or fewer if there are not that many. */
export function slotCount(posts: readonly SignagePost[], config: SignageConfig): number {
  return Math.min(config.max_posts || 3, cardsOf(posts, config).length);
}

/**
 * The next post for a card that is swapped: the first from `cursor` on that is not on the
 * screen already. -1 when every post is showing.
 */
export function nextCard(count: number, showing: readonly number[], cursor: number): number {
  if (count <= showing.length) return -1;
  for (let i = 0; i < count; i++) {
    const candidate = (cursor + i) % count;
    if (!showing.includes(candidate)) return candidate;
  }
  return -1;
}

/** Why the screen has nothing to show: no posts, or (a slideshow) none with pictures. */
export function nothingToShow(feed: SignageFeed): 'nothing' | 'noImages' | null {
  if (feed.config.display_mode === 'feed') {
    return cardsOf(feed.posts, feed.config).length ? null : 'nothing';
  }
  if (slidesOf(feed.posts, feed.config).length) return null;
  return feed.posts.length ? 'noImages' : 'nothing';
}

/**
 * When to fetch again: the slideshow after a round of its slides, at least a minute; the
 * feed after each card has been swapped four times, at least five minutes.
 */
export function reloadMs(feed: SignageFeed | null): number {
  if (!feed) return 60_000;
  const ms = intervalMs(feed.config);
  if (feed.config.display_mode === 'feed') {
    return Math.max(ms * slotCount(feed.posts, feed.config) * 4, 300_000);
  }
  return Math.max(ms * slidesOf(feed.posts, feed.config).length, 60_000);
}

/** The post's text as plain words (a mention shows as the name). */
export function textOf(post: SignagePost, config: SignageConfig): string {
  return config.show_body && post.body ? plainText(post.body).trim() : '';
}

/** «Ella, Noah · Publisert av Kari»: who it is about, and who wrote it when that is someone else. */
export function namesOf(post: SignagePost, config: SignageConfig): string {
  if (!config.show_contact_name) return '';
  const parts = post.contact_names?.length ? [post.contact_names.join(', ')] : [];
  if (post.author_name && post.author_name !== parts[0]) {
    parts.push(t('signage.postedBy', { name: post.author_name }));
  }
  return parts.join(' · ');
}

/** A card with only text gets bigger letters the shorter the text is. */
export function textSize(text: string): 'xl' | 'lg' | 'md' | 'sm' {
  if (text.length < 80) return 'xl';
  if (text.length < 200) return 'lg';
  if (text.length < 500) return 'md';
  return 'sm';
}

/** The choices for «Tidsperiode», in days (null: all). */
export const PERIODS = [7, 30, 90, 180, 365, 730, 1095, 1460, 1825, null] as const;
/** The choices for «Tid per bilde», in seconds. */
export const INTERVALS = [5, 10, 15, 20, 30, 60] as const;

/** «Siste 3 måneder», «Alt». */
export function periodLabel(days: number | null): string {
  if (days === null) return t('signage.allTime');
  const key = `signage.days${days}`;
  return hasMessage(key) ? t(key) : t('signage.daysBack', { n: days });
}

/**
 * Where a screen may be shown from, when it is locked: «Bare fra 192.168.1.0/24», or
 * «Bare fra Norge og Sverige» (the address list decides alone when both are set).
 */
export function placesLabel(screen: SignageScreen): string | null {
  if (screen.allowed_ips) {
    return t('signage.onlyFrom', { places: formatList(splitList(screen.allowed_ips)) });
  }
  if (screen.allowed_countries) {
    const names = splitList(screen.allowed_countries).map((c) => countryName(c, intlLocale()));
    return t('signage.onlyFrom', { places: formatList(names) });
  }
  return null;
}

/** «Bildekarusell · 3 personer · Siste 30 dager · Bare fra Norge · Sist vist i går». */
export function screenSummary(screen: SignageScreen, now = new Date()): string {
  const count = screen.contact_uuids.length;
  const parts = [
    t(`signage.mode_${screen.display_mode}`),
    count === 1 ? t('signage.personOne') : t('signage.persons', { count }),
    screen.days_back ? periodLabel(screen.days_back) : t('signage.allPosts')
  ];
  const places = placesLabel(screen);
  if (places) parts.push(places);
  if (screen.last_accessed_at) {
    parts.push(t('signage.lastSeenAt', { when: formatAgoInline(screen.last_accessed_at, now) }));
  }
  return parts.join(' · ');
}

/** The address to open on the TV. The same as v1's, so it keeps working after the switch. */
export function screenLink(origin: string, token: string): string {
  return `${origin}/signage/${token}`;
}
