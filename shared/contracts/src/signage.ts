// Infoskjerm (signage): a screen on a TV or a tablet shows the photos and posts about the
// people you choose, through a secret link and without a login. The API is v1's
// (backend/src/routes/signage.js): the screens under /api/signage (the household's admins
// only), and the feed and its pictures by token under /api/signage/feed/:token and
// /api/signage/media/:token (optionally only from some addresses or countries).
import { z } from 'zod';
import { Timestamp } from './common.ts';

/** One picture at a time, or a grid of 1–6 posts. */
export const SignageMode = z.enum(['slideshow', 'feed']);
export type SignageMode = z.infer<typeof SignageMode>;

/** Posts for «Alle», or for «Alle» and «Familie». */
export const SignageVisibility = z.enum(['shared', 'shared_family']);
export type SignageVisibility = z.infer<typeof SignageVisibility>;

/** The grid's direction in feed mode: side by side (a wide TV) or above each other. */
export const SignageLayout = z.enum(['horizontal', 'vertical']);
export type SignageLayout = z.infer<typeof SignageLayout>;

/** A post with several pictures: one after the other, a collage of up to 4, or the first. */
export const SignageMultiImage = z.enum(['rotate', 'collage', 'first']);
export type SignageMultiImage = z.infer<typeof SignageMultiImage>;

/** The whole picture with black edges, or filling the screen (cropped). */
export const SignageImageFit = z.enum(['contain', 'cover']);
export type SignageImageFit = z.infer<typeof SignageImageFit>;

/** How the screen looks: what the feed sends along with the posts. */
export const SignageConfig = z.object({
  display_mode: SignageMode,
  /** Seconds per picture (slideshow) or between card swaps (feed), 5–120. */
  slide_interval: z.number().int(),
  show_body: z.boolean(),
  show_contact_name: z.boolean(),
  show_reactions: z.boolean(),
  show_comments: z.boolean(),
  show_date: z.boolean(),
  /** Cards at once in feed mode, 1–6. */
  max_posts: z.number().int(),
  feed_layout: SignageLayout,
  multi_image: SignageMultiImage,
  image_fit: SignageImageFit
});
export type SignageConfig = z.infer<typeof SignageConfig>;

export const SignageScreen = SignageConfig.extend({
  uuid: z.string(),
  name: z.string(),
  /** The secret in the link; null for screens made before tokens were kept (make a new one). */
  token: z.string().nullable(),
  is_active: z.boolean(),
  /** The people whose posts it shows. */
  contact_uuids: z.array(z.string()),
  visibility_filter: SignageVisibility,
  /** Only posts from the last so many days; null for all. */
  days_back: z.number().int().nullable(),
  shuffle: z.boolean(),
  include_sensitive: z.boolean(),
  /**
   * Only from these addresses and IPv4 ranges («192.168.1.0/24, 203.0.113.7»); null: from
   * anywhere. When set, the country list is not used.
   */
  allowed_ips: z.string().nullable(),
  /** Only from these countries («NO, SE»; the local network always passes); null: any. */
  allowed_countries: z.string().nullable(),
  /** When the screen last fetched its posts. */
  last_accessed_at: Timestamp.nullable(),
  created_at: Timestamp
});
export type SignageScreen = z.infer<typeof SignageScreen>;

/** The household's screens (admins only). */
export const SignageScreens = z.object({
  screens: z.array(SignageScreen),
  /** The address this request came from, as a hint for a screen's address list. */
  client_ip: z.string(),
  /** Whether the server has its country database: without it a country list lets only the local network in. */
  geo_ready: z.boolean()
});
export type SignageScreens = z.infer<typeof SignageScreens>;

/** The answer to a new or changed screen. */
export const SignageScreenSaved = z.object({ screen: SignageScreen });
export type SignageScreenSaved = z.infer<typeof SignageScreenSaved>;

/** A new secret link: the old one stops working. */
export const SignageToken = z.object({ token: z.string() });
export type SignageToken = z.infer<typeof SignageToken>;

/** A new screen, or the whole form when one is changed. The server clamps the numbers. */
export const SignageInput = SignageConfig.extend({
  name: z.string().trim().min(1).max(255),
  contact_uuids: z.array(z.string()).min(1),
  visibility_filter: SignageVisibility,
  days_back: z.number().int().positive().nullable(),
  shuffle: z.boolean(),
  /** Comma-separated; empty or left out: from anywhere. The server refuses what it can't read. */
  allowed_ips: z.string().max(1000).optional(),
  allowed_countries: z.string().max(1000).optional()
});
export type SignageInput = z.infer<typeof SignageInput>;

/** A picture of a post, under /uploads (fetched through the token's media route). */
export const SignageImage = z.object({
  file_path: z.string(),
  thumbnail_path: z.string().nullable()
});
export type SignageImage = z.infer<typeof SignageImage>;

/** A post as the screen gets it. What the screen does not show is null. */
export const SignagePost = z.object({
  body: z.string().nullable(),
  post_date: Timestamp.nullable(),
  /** First names of the chosen people the post is about or tags. */
  contact_names: z.array(z.string()).nullable(),
  /** First name of who wrote it. */
  author_name: z.string().nullable(),
  images: z.array(SignageImage),
  reactions: z.number().int().nullable(),
  /** The 3 newest. */
  comments: z.array(z.object({ body: z.string(), author: z.string() })).nullable()
});
export type SignagePost = z.infer<typeof SignagePost>;

export const SignageFeed = z.object({ config: SignageConfig, posts: z.array(SignagePost) });
export type SignageFeed = z.infer<typeof SignageFeed>;
