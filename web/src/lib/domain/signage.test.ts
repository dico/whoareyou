import { describe, expect, it } from 'vitest';
import type { SignageConfig, SignagePost, SignageScreen } from '#contracts';
import {
  cardsOf,
  namesOf,
  nextCard,
  nothingToShow,
  periodLabel,
  picturesOf,
  reloadMs,
  screenLink,
  screenSummary,
  slidesOf,
  slotCount,
  textOf,
  textSize
} from './signage.ts';

const config: SignageConfig = {
  display_mode: 'slideshow',
  slide_interval: 10,
  show_body: true,
  show_contact_name: true,
  show_reactions: false,
  show_comments: false,
  show_date: true,
  max_posts: 3,
  feed_layout: 'horizontal',
  multi_image: 'rotate',
  image_fit: 'contain'
};

const image = (name: string) => ({
  file_path: `/uploads/posts/${name}.webp`,
  thumbnail_path: null
});

function post(images: string[], body: string | null = null): SignagePost {
  return {
    body,
    post_date: '2026-12-01T10:00:00.000Z',
    contact_names: ['Ella'],
    author_name: null,
    images: images.map(image),
    reactions: null,
    comments: null
  };
}

const posts = [post(['a', 'b', 'c']), post([], 'Bare tekst'), post(['d'])];

describe('the slideshow', () => {
  it('has a slide per picture when the pictures take turns, and one per post otherwise', () => {
    expect(slidesOf(posts, config).map((p) => p.images.map((i) => i.file_path))).toEqual([
      ['/uploads/posts/a.webp'],
      ['/uploads/posts/b.webp'],
      ['/uploads/posts/c.webp'],
      ['/uploads/posts/d.webp']
    ]);
    expect(slidesOf(posts, { ...config, multi_image: 'collage' })).toHaveLength(2);
  });

  it('shows one picture, or up to four in a collage', () => {
    const many = post(['a', 'b', 'c', 'd', 'e']);
    expect(picturesOf(many, config)).toHaveLength(1);
    expect(picturesOf(many, { ...config, multi_image: 'first' })).toHaveLength(1);
    expect(picturesOf(many, { ...config, multi_image: 'collage' })).toHaveLength(4);
  });

  it('fetches again after a round, at least each minute', () => {
    expect(reloadMs({ config, posts })).toBe(60_000);
    const slow = { ...config, slide_interval: 30 };
    expect(reloadMs({ config: slow, posts })).toBe(120_000);
    expect(reloadMs(null)).toBe(60_000);
  });
});

describe('the feed', () => {
  const feed = { ...config, display_mode: 'feed' as const };

  it('has cards with a picture or a text it shows', () => {
    expect(cardsOf(posts, feed)).toHaveLength(3);
    expect(cardsOf(posts, { ...feed, show_body: false })).toHaveLength(2);
    expect(cardsOf([post([], '   ')], feed)).toHaveLength(0);
    expect(slotCount(posts, { ...feed, max_posts: 6 })).toBe(3);
    expect(slotCount(posts, { ...feed, max_posts: 2 })).toBe(2);
  });

  it('swaps a card for the next post that is not showing', () => {
    expect(nextCard(5, [0, 1, 2], 3)).toBe(3);
    expect(nextCard(5, [3, 1, 2], 4)).toBe(4);
    expect(nextCard(5, [3, 4, 2], 0)).toBe(0);
    expect(nextCard(5, [0, 4, 2], 1)).toBe(1);
    // Every post is showing: nothing to swap
    expect(nextCard(3, [0, 1, 2], 0)).toBe(-1);
  });

  it('fetches again at most every five minutes', () => {
    expect(reloadMs({ config: feed, posts })).toBe(300_000);
    expect(reloadMs({ config: { ...feed, slide_interval: 60 }, posts })).toBe(720_000);
  });
});

describe('what the screen says', () => {
  it('says why there is nothing', () => {
    expect(nothingToShow({ config, posts })).toBeNull();
    expect(nothingToShow({ config, posts: [] })).toBe('nothing');
    expect(nothingToShow({ config, posts: [post([], 'Tekst')] })).toBe('noImages');
    expect(nothingToShow({ config: { ...config, display_mode: 'feed' }, posts: [] })).toBe(
      'nothing'
    );
  });

  it('shows the text without mention markup, and only when the screen shows texts', () => {
    const tagged = post([], 'På tur med @[abc-123:Noah] i dag');
    expect(textOf(tagged, config)).toBe('På tur med Noah i dag');
    expect(textOf(tagged, { ...config, show_body: false })).toBe('');
  });

  it('names who it is about, and who wrote it when that is someone else', () => {
    const p = { ...post(['a']), contact_names: ['Ella', 'Noah'], author_name: 'Kari' };
    expect(namesOf(p, config)).toBe('Ella, Noah · Publisert av Kari');
    expect(namesOf({ ...p, contact_names: ['Kari'] }, config)).toBe('Kari');
    expect(namesOf(p, { ...config, show_contact_name: false })).toBe('');
  });

  it('gives short texts bigger letters', () => {
    expect(textSize('Hei')).toBe('xl');
    expect(textSize('x'.repeat(150))).toBe('lg');
    expect(textSize('x'.repeat(300))).toBe('md');
    expect(textSize('x'.repeat(600))).toBe('sm');
  });
});

describe('the screens in Innstillinger', () => {
  const screen: SignageScreen = {
    ...config,
    uuid: 's1',
    name: 'Stua',
    token: 'abc',
    is_active: true,
    contact_uuids: ['p1', 'p2', 'p3'],
    visibility_filter: 'shared',
    days_back: 90,
    shuffle: false,
    include_sensitive: false,
    allowed_ips: null,
    allowed_countries: null,
    last_accessed_at: '2026-12-07T18:00:00.000Z',
    created_at: '2026-11-01T10:00:00.000Z'
  };

  it('sums a screen up', () => {
    const now = new Date('2026-12-08T12:00:00');
    expect(screenSummary(screen, now)).toBe(
      'Bildekarusell · 3 personer · Siste 3 måneder · Sist vist i går'
    );
    expect(
      screenSummary(
        { ...screen, contact_uuids: ['p1'], days_back: null, last_accessed_at: null },
        now
      )
    ).toBe('Bildekarusell · 1 person · Alle innlegg');
  });

  it('names the periods as v1 did', () => {
    expect(periodLabel(7)).toBe('Siste 7 dager');
    expect(periodLabel(365)).toBe('Siste år');
    expect(periodLabel(14)).toBe('Siste 14 dager');
    expect(periodLabel(null)).toBe('Alt');
  });

  it('links to the screen where v1 had it', () => {
    expect(screenLink('https://example.test', 'tok')).toBe('https://example.test/signage/tok');
  });
});
