import { z } from 'zod';
import { OptionalText, PersonRef, GroupRef, Yes } from './contacts.ts';
import { isWebUrl, Timestamp } from './common.ts';

/** Who may see a post: everyone in the family ('shared', 'family'), a circle, or only the writer. */
export const PostVisibility = z.enum(['shared', 'family', 'circle', 'private']);
export type PostVisibility = z.infer<typeof PostVisibility>;

/** A person on a post, and whether they are close to you (family or followed, «Nære»). */
export const PostPerson = PersonRef.extend({ avatar: z.string().nullable(), close: z.boolean() });
export type PostPerson = z.infer<typeof PostPerson>;

/** A photo, video or document on a post. Paths are under /uploads. */
export const PostMedia = z.object({
  id: z.number().int(),
  file_path: z.string(),
  medium_path: z.string().nullable(),
  thumbnail_path: z.string().nullable(),
  file_type: z.string(),
  original_name: z.string().nullable()
});
export type PostMedia = z.infer<typeof PostMedia>;

export const LinkPreview = z.object({
  url: z.string(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  image_url: z.string().nullable(),
  site_name: z.string().nullable()
});
export type LinkPreview = z.infer<typeof LinkPreview>;

/**
 * A stored link card as it may be shown: null when its address is not http(s), and without a
 * picture that is not. Rows written before the server checked this can hold anything
 * (docs/security-network.md «Links from users»).
 */
export function safeLinkPreview<T extends { url: string; image_url: string | null }>(row: T): T | null {
  if (!isWebUrl(row.url)) return null;
  return isWebUrl(row.image_url) ? row : { ...row, image_url: null };
}

/** Scraped text: v1 sends '' for what the page did not have. */
const Scraped = z
  .string()
  .nullish()
  .transform((s) => s?.trim() || null);

/**
 * GET /api/posts/link-preview?url= (v1's route): what the page says about itself, for the
 * card the composer shows while writing. Nothing found is all null but the url.
 */
export const LinkPreviewFound = z.object({
  url: z.string(),
  title: Scraped,
  description: Scraped,
  image_url: Scraped,
  site_name: Scraped
});
export type LinkPreviewFound = z.infer<typeof LinkPreviewFound>;

/**
 * A group tagged on a post («Robert med FOSEN UTVIKLING AS»): the group, never its members
 * one by one. Who was in it then is asked for separately (PostGroupMembers).
 */
export const PostGroup = GroupRef.extend({ type: z.string(), logo: z.string().nullable() });
export type PostGroup = z.infer<typeof PostGroup>;

/** One post in v2's timeline, memories and a person's Tidslinje tab. */
export const TimelinePost = z.object({
  uuid: z.string(),
  /** v1's markup: mentions are written @[uuid:Name]. */
  body: z.string(),
  post_date: Timestamp,
  place: z.string().nullable(),
  visibility: PostVisibility,
  /** The circle that sees it, when `visibility` is 'circle'. */
  circle: z.object({ uuid: z.string(), name: z.string() }).nullable().default(null),
  is_sensitive: z.boolean(),
  /** Who wrote it: a family member's or a portal guest's contact. */
  author: z
    .object({ uuid: z.string().nullable(), name: z.string(), avatar: z.string().nullable() })
    .nullable(),
  /** The person the post is about (v1's profile post). */
  about: PostPerson.nullable(),
  /** The group it was written in (v1's group post). */
  group: GroupRef.nullable(),
  /** Tagged people, without `about`. */
  people: z.array(PostPerson),
  /** Tagged groups (post_groups; v1 does not have them). */
  groups: z.array(PostGroup).default([]),
  media: z.array(PostMedia),
  link_preview: LinkPreview.nullable(),
  comment_count: z.number().int(),
  reaction_count: z.number().int(),
  reacted: z.boolean(),
  /** Up to three first names, for «Ola og Kari liker dette». */
  reaction_names: z.array(z.string()),
  /**
   * Shown under «Nære»: about or tagging someone close, in a group you follow,
   * or about nobody in particular (domain/posts/queries.ts).
   */
  close: z.boolean(),
  /** Written by the signed-in user (created_by): «egne» in the role's permissions. */
  mine: z.boolean().default(false),
  /**
   * The user may change it: text, people, place, where it is and its photos. Their own, or
   * anyone's with «Slette innlegg» for all (admins).
   */
  can_edit: z.boolean().default(false),
  /** The user may change who sees it: their own, or an admin. */
  can_change_visibility: z.boolean().default(false)
});
export type TimelinePost = z.infer<typeof TimelinePost>;

export const TimelineScope = z.enum(['close', 'all']);
export type TimelineScope = z.infer<typeof TimelineScope>;

/** A calendar date, YYYY-MM-DD. */
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

/** The query string of GET /api/posts/timeline. */
export const TimelineQuery = z.object({
  scope: TimelineScope.catch('all'),
  /** Only posts about or tagging this person (their Tidslinje tab). */
  contact: z.string().trim().min(1).optional(),
  /** Only posts in this group and the groups under it (its Tidslinje tab). */
  group: z.string().trim().min(1).optional(),
  cursor: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).catch(20)
});
export type TimelineQuery = z.infer<typeof TimelineQuery>;

/** Posts about others that «Nære» left out, folded into one line («2 innlegg om andre»). */
export const HiddenPosts = z.object({
  count: z.number().int(),
  /** The first few people they are about. */
  people: z.array(PersonRef.extend({ avatar: z.string().nullable() }))
});
export type HiddenPosts = z.infer<typeof HiddenPosts>;

/**
 * GET /api/posts/timeline?scope=close|all&contact=<uuid>&group=<uuid>&cursor=<next>&limit=20
 * Newest first. `others` counts what scope=close left out between the newest
 * and the oldest post on this page (to the end, on the last page).
 */
export const TimelinePage = z.object({
  posts: z.array(TimelinePost),
  next: z.string().nullable(),
  others: HiddenPosts
});
export type TimelinePage = z.infer<typeof TimelinePage>;

/** A post from this day in an earlier year. */
export const MemoryPost = TimelinePost.extend({ years_ago: z.number().int() });
export type MemoryPost = z.infer<typeof MemoryPost>;

/**
 * GET /api/posts/memories/day?date=YYYY-MM-DD&days=1|7
 * Posts from the same day (or the week around it) in earlier years, newest
 * first, without those you hid. `highlight` is the day's pick among them
 * (domain/posts/memories.ts): photos and close people first, never the same
 * as yesterday's.
 */
export const MemoryDay = z.object({
  date: z.string(),
  days: z.number().int(),
  highlight: z.string().nullable(),
  posts: z.array(MemoryPost)
});
export type MemoryDay = z.infer<typeof MemoryDay>;

/** The query string of GET /api/posts/memories/day; today and one day when left out. */
export const MemoryDayQuery = z.object({
  date: Day.optional(),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(7)]))
    .catch(1)
});
export type MemoryDayQuery = z.infer<typeof MemoryDayQuery>;

/**
 * GET /api/posts/gallery?contact=<uuid> (v1): every photo on posts about or tagging someone,
 * or with them tagged in one of its photos.
 */
export const GalleryImage = z.object({
  /** post_media id, for the photo's tags. */
  id: z.number().int(),
  file_path: z.string(),
  thumbnail_path: z.string().nullable(),
  /** image/jpeg, video/mp4 … */
  file_type: z.string().optional(),
  post_uuid: z.string(),
  post_body: z.string().nullable(),
  post_date: Timestamp,
  reaction_count: z.coerce.number().int(),
  comment_count: z.coerce.number().int()
});
export type GalleryImage = z.infer<typeof GalleryImage>;

export const Gallery = z.object({ images: z.array(GalleryImage) });
export type Gallery = z.infer<typeof Gallery>;

/** A photo with a position from its file (GPS), on a post the caller can see: the map's photo layer. */
export const MapPhoto = z.object({
  /** The photo's id (post_media). */
  id: z.number().int(),
  post_uuid: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  file_path: z.string(),
  medium_path: z.string().nullable(),
  thumbnail_path: z.string().nullable(),
  /** The day it was taken, from the file (YYYY-MM-DD), if known. */
  taken_at: z.string().nullable(),
  post_date: Timestamp,
  /** The post's text, v1's markup. */
  body: z.string(),
  place: z.string().nullable(),
  /** Who the post is about, and who is tagged, as far as the caller can see them. */
  about: PostPerson.nullable(),
  people: z.array(PostPerson),
  /** Shown under «Nære», by the timeline's rule. */
  close: z.boolean()
});
export type MapPhoto = z.infer<typeof MapPhoto>;

/** GET /api/posts/map: newest first. */
export const PhotoMap = z.object({ photos: z.array(MapPhoto) });
export type PhotoMap = z.infer<typeof PhotoMap>;

/** GET /api/posts/:uuid/view: one post as the timeline shows it. */
export const PostView = z.object({ post: TimelinePost });
export type PostView = z.infer<typeof PostView>;

/**
 * GET /api/posts/:uuid/groups/:groupUuid/members: «Medlemmer på den tiden», who was in a
 * group tagged on the post (or the group it was written in) on the post's day, by the
 * memberships' start and end dates. Worked out when asked, never stored. People you can
 * see only, by name.
 */
export const PostGroupMembers = z.object({
  /** The post's day, YYYY-MM-DD. */
  date: z.string(),
  members: z.array(
    PersonRef.extend({ avatar: z.string().nullable(), title: z.string().nullable() })
  )
});
export type PostGroupMembers = z.infer<typeof PostGroupMembers>;

// ── Writing ─────────────────────────────────────────────────────────────────
// Lenient like v1: a missing body is '', an unknown visibility is 'shared'.

const UuidList = z.array(z.string().trim().min(1).max(64)).max(200);

/** A date and time, or a calendar date (YYYY-MM-DD) for a backdated post. */
const PostDate = z
  .string()
  .trim()
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid post_date');

export const LinkPreviewInput = z
  .object({
    /** Only http(s): the card is a link others open. */
    url: z.string().trim().min(1).refine(isWebUrl, 'Not a web address'),
    title: z.string().nullish(),
    description: z.string().nullish(),
    /** http(s), or nothing ('' from v1's scraper is nothing). */
    image_url: z
      .string()
      .trim()
      .nullish()
      .refine((v) => !v || isWebUrl(v), 'Not a web address'),
    site_name: z.string().nullish()
  })
  .nullable();

/**
 * POST /api/posts. A post needs something in it: text, a link card, or `has_media` when
 * photos or files follow (POST /api/posts/:uuid/media; the composer takes the post back if
 * none get through). Otherwise 400 with `fields.body`.
 */
export const PostInput = z
  .object({
    body: z.preprocess((v) => v ?? '', z.string().max(60_000)),
    post_date: PostDate.nullish(),
    /** The person the post is about. */
    about_contact_uuid: z.string().trim().nullish(),
    /** The group the post is about (instead of a person). */
    company_uuid: z.string().trim().nullish(),
    contact_uuids: UuidList.optional(),
    /** Groups to tag: the group itself, not its members. */
    group_uuids: UuidList.optional(),
    visibility: PostVisibility.optional().catch('shared'),
    circle_uuid: z.string().trim().nullish(),
    is_sensitive: Yes.optional(),
    link_preview: LinkPreviewInput.optional(),
    place: OptionalText(200).optional(),
    /** Photos or files follow, so the text may be empty. */
    has_media: Yes.optional()
  })
  .refine((p) => Boolean(p.body.trim() || p.link_preview?.url || p.has_media), {
    path: ['body'],
    message: 'A post needs text, a link or photos'
  });
export type PostInput = z.infer<typeof PostInput>;

/** PUT /api/posts/:uuid: only what is sent changes; null clears about, group and link. */
export const PostPatch = z.object({
  body: z.string().max(60_000).optional(),
  post_date: PostDate.optional(),
  about_contact_uuid: z.string().trim().nullable().optional(),
  company_uuid: z.string().trim().nullable().optional(),
  contact_uuids: UuidList.optional(),
  /** Replaces the tagged groups; left out, they stay (v1 never sends it). */
  group_uuids: UuidList.optional(),
  visibility: PostVisibility.optional().catch('shared'),
  circle_uuid: z.string().trim().nullish(),
  is_sensitive: Yes.optional(),
  link_preview: LinkPreviewInput.optional(),
  place: OptionalText(200).optional()
});
export type PostPatch = z.infer<typeof PostPatch>;

/** POST /api/posts answers with the new post; v2 needs only its uuid (to add photos). */
export const PostCreated = z.object({ post: z.object({ uuid: z.string() }) });
export type PostCreated = z.infer<typeof PostCreated>;

/**
 * POST /api/posts/:uuid/media (v1) answers with the files and the day most of the photos
 * were taken (YYYY-MM-DD, from EXIF; null when none or today). v2 sends one file at a time and
 * reads the day each was taken (taken_at), to work out the post's day from all of them;
 * anything else counts as no day: the photos are saved either way.
 */
export const MediaAdded = z.object({
  suggestedDate: z.string().nullable().catch(null),
  media: z.array(z.object({ taken_at: z.string().nullable().catch(null) })).catch([])
});
export type MediaAdded = z.infer<typeof MediaAdded>;

/** POST /api/posts/:uuid/comments and the portal's. */
export const CommentInput = z.object({ body: z.string().trim().min(1).max(10_000) });
export type CommentInput = z.infer<typeof CommentInput>;

/**
 * One comment on a post, in v1's shape: plain text (no mentions), by a member, a portal guest
 * or a contact from an import. `user.first_name` is the name shown; `contact_uuid` links it.
 */
export const PostComment = z.object({
  id: z.number().int(),
  body: z.string(),
  created_at: Timestamp,
  user: z.object({ first_name: z.string(), avatar: z.string().nullable() }),
  contact_uuid: z.string().nullable(),
  /** Written by the signed-in user. */
  is_own: z.boolean(),
  /** The signed-in user may remove it: their own, or any as the household's admin. */
  can_delete: z.boolean().default(false)
});
export type PostComment = z.infer<typeof PostComment>;

/** GET /api/posts/:uuid/comments: oldest first. */
export const PostComments = z.object({ comments: z.array(PostComment) });
export type PostComments = z.infer<typeof PostComments>;

/** POST /api/posts/:uuid/comments answers with the new comment. */
export const CommentCreated = z.object({ comment: PostComment });
export type CommentCreated = z.infer<typeof CommentCreated>;

/**
 * POST /api/posts/:uuid/media/:id/rotate: turned 90° clockwise. The files get new names, so
 * no browser keeps showing the old picture from its cache.
 */
export const MediaRotated = z.object({
  media: z.object({
    id: z.number().int(),
    file_path: z.string(),
    medium_path: z.string().nullable(),
    thumbnail_path: z.string().nullable()
  })
});
export type MediaRotated = z.infer<typeof MediaRotated>;
