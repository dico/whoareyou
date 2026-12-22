import { z } from "zod";
import { Timestamp } from "./common.ts";
import { OptionalText } from "./contacts.ts";
import { PublicWish, PublicWishPerson, ShopUrl } from "./gifts.ts";

// The family portal for guests (backend/src/routes/portal.js, docs/portal.md): grandparents
// and the like, signed in with an e-mail and password or a share link, see the shared posts
// about the people they were given, and can like, comment and write posts about them.
// The admin side (/api/portal-admin) is in ./portal-admin.ts.

/** POST /api/portal/auth/login. */
export const PortalLoginInput = z.object({
  email: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(1000),
});
export type PortalLoginInput = z.infer<typeof PortalLoginInput>;

/** POST /api/portal/auth/link: the token from a share link (/portal/s#<token>). */
export const PortalShareLinkInput = z.object({
  token: z.string().trim().min(1).max(200),
});
export type PortalShareLinkInput = z.infer<typeof PortalShareLinkInput>;

/** The signed-in guest, as the guest sees it. */
export const PortalSelf = z.object({
  uuid: z.string(),
  display_name: z.string(),
});
export type PortalSelf = z.infer<typeof PortalSelf>;

/**
 * POST /api/portal/auth/login, /auth/link and /auth/refresh: the access token (15 minutes,
 * kept in memory only). The refresh token is the httpOnly cookie, never in the answer.
 */
export const PortalSignedIn = z.object({
  token: z.string(),
  guest: PortalSelf,
});
export type PortalSignedIn = z.infer<typeof PortalSignedIn>;

/**
 * What a guest may do besides reading the posts about their people (docs/portal.md «Rights
 * per guest»), set by the household's admin. The API refuses what is off (403).
 */
export const PortalRights = z.object({
  /** Write posts and comments (on by default). Hearts are always allowed. */
  can_post: z.boolean(),
  /** See the wishlists of the people they may see (Ønskelister). */
  see_wishlists: z.boolean(),
  /** Add, change and remove wishes on their own list (needs the guest linked to a person). */
  edit_own_wishes: z.boolean(),
  /** See the family tree around their people (Slektstre). */
  see_tree: z.boolean(),
});
export type PortalRights = z.infer<typeof PortalRights>;
export type PortalRight = keyof PortalRights;

/**
 * GET /api/portal/me. `rights` are what the guest may do now: edit_own_wishes is off while
 * the guest is not linked to a person (or the person is sensitive), whatever the admin set.
 */
export const PortalMe = z.object({ guest: PortalSelf, rights: PortalRights });
export type PortalMe = z.infer<typeof PortalMe>;

/**
 * GET /api/portal/notification-prefs: digest e-mails. `enabled` is the admin's switch; the
 * guest sets the two kinds, and only when they have an e-mail address.
 */
export const PortalNotificationPrefs = z.object({
  enabled: z.boolean(),
  has_email: z.boolean(),
  prefs: z.object({ new_post: z.boolean(), new_comment: z.boolean() }),
});
export type PortalNotificationPrefs = z.infer<typeof PortalNotificationPrefs>;

/** PUT /api/portal/notification-prefs: a kind left out stays as it is. */
export const PortalNotificationPrefsInput = z.object({
  new_post: z.boolean().optional(),
  new_comment: z.boolean().optional(),
});
export type PortalNotificationPrefsInput = z.infer<
  typeof PortalNotificationPrefsInput
>;

/** The plain answer of a write that returns nothing else ({ message: 'Prefs updated' }). */
export const PortalMessage = z.object({ message: z.string() });
export type PortalMessage = z.infer<typeof PortalMessage>;

/** One of the people the guest may see. `avatar` is a path under /uploads. */
export const PortalContact = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  avatar: z.string().nullable(),
});
export type PortalContact = z.infer<typeof PortalContact>;

/** GET /api/portal/contacts: by first name. */
export const PortalContacts = z.object({ contacts: z.array(PortalContact) });
export type PortalContacts = z.infer<typeof PortalContacts>;

/** GET /api/portal/contacts/:uuid/gallery: the photos on a person's posts, newest first. */
export const PortalGalleryImage = z.object({
  file_path: z.string(),
  thumbnail_path: z.string().nullable(),
  post_date: Timestamp,
});
export type PortalGalleryImage = z.infer<typeof PortalGalleryImage>;

export const PortalGallery = z.object({ images: z.array(PortalGalleryImage) });
export type PortalGallery = z.infer<typeof PortalGallery>;

/**
 * GET /api/portal/timeline (everyone the guest may see) and
 * /api/portal/contacts/:uuid/timeline (one person): ?limit=&offset=, limit at most 50.
 */
export const PortalTimelineQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).catch(20),
  offset: z.coerce.number().int().min(0).catch(0),
});
export type PortalTimelineQuery = z.infer<typeof PortalTimelineQuery>;

export const PortalPersonRef = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
});
export type PortalPersonRef = z.infer<typeof PortalPersonRef>;

/** A file on a post. `medium_path` is the picture made for the screen, when there is one. */
export const PortalMedia = z.object({
  file_path: z.string(),
  medium_path: z.string().nullable(),
  thumbnail_path: z.string().nullable(),
  file_type: z.string().nullable(),
  file_size: z.coerce.number().nullable(),
});
export type PortalMedia = z.infer<typeof PortalMedia>;

/**
 * One post in a portal timeline: only shared, non-sensitive posts, and only the people the
 * guest may see. `author` is who wrote it (a member or a guest with a contact), `about` the
 * person it is about; `is_own` is a post this guest wrote, which they may change or delete.
 */
export const PortalPost = z.object({
  uuid: z.string(),
  body: z.string().nullable(),
  post_date: Timestamp,
  about: PortalPersonRef.extend({ avatar: z.string().nullable() }).nullable(),
  contacts: z.array(PortalPersonRef),
  media: z.array(PortalMedia),
  reaction_count: z.coerce.number().int(),
  reacted: z.boolean(),
  reaction_names: z.array(z.string()),
  comment_count: z.coerce.number().int(),
  author: z
    .object({ name: z.string(), avatar: z.string().nullable() })
    .nullable(),
  is_own: z.boolean(),
});
export type PortalPost = z.infer<typeof PortalPost>;

export const PortalTimeline = z.object({
  posts: z.array(PortalPost),
  hasMore: z.boolean(),
});
export type PortalTimeline = z.infer<typeof PortalTimeline>;

/**
 * POST /api/portal/posts: a guest's post about one of their people. `has_media` lets the text
 * be empty when photos follow (POST /api/portal/posts/:uuid/media, field `media`, up to 10).
 */
export const PortalPostInput = z.object({
  body: z.string().max(60_000).default(""),
  contact_uuid: z.string().trim().min(1).max(64),
  has_media: z.boolean().optional(),
});
export type PortalPostInput = z.infer<typeof PortalPostInput>;

export const PortalPostCreated = z.object({
  post: z.object({ uuid: z.string(), id: z.number().int() }),
});
export type PortalPostCreated = z.infer<typeof PortalPostCreated>;

/** A comment, oldest first. `author` is the name shown; `is_own` the guest may delete. */
export const PortalComment = z.object({
  id: z.number().int(),
  body: z.string(),
  created_at: Timestamp,
  author: z.string(),
  avatar: z.string().nullable(),
  is_own: z.boolean(),
});
export type PortalComment = z.infer<typeof PortalComment>;

/** GET /api/portal/posts/:uuid/comments. */
export const PortalComments = z.object({ comments: z.array(PortalComment) });
export type PortalComments = z.infer<typeof PortalComments>;

/** POST /api/portal/posts/:uuid/reactions: a heart on or off, and who has one now. */
export const PortalReaction = z.object({
  reacted: z.boolean(),
  reaction_count: z.number().int(),
  reaction_names: z.array(z.string()),
});
export type PortalReaction = z.infer<typeof PortalReaction>;

// ── Wishlists (see_wishlists, edit_own_wishes) ─────────────────────────────

/**
 * A wish as a guest sees it: what a share link shows (PublicWish), and the wish's own note
 * (`notes`), which the guest changes on their own list. `image` is a path under /uploads or
 * a shop's address.
 */
export const PortalWish = PublicWish.extend({ notes: z.string().nullable() });
export type PortalWish = z.infer<typeof PortalWish>;

/**
 * Whose list it is. `own`: the guest's own (the person they are linked to), where a wish
 * bought as a surprise still shows as open; `editable`: they may change it (edit_own_wishes).
 */
export const PortalWishPerson = PublicWishPerson.extend({
  uuid: z.string(),
  own: z.boolean(),
  editable: z.boolean(),
  items: z.array(PortalWish),
});
export type PortalWishPerson = z.infer<typeof PortalWishPerson>;

/** GET /api/portal/wishlists: the guest's own list first, then their people by first name. */
export const PortalWishlists = z.object({ people: z.array(PortalWishPerson) });
export type PortalWishlists = z.infer<typeof PortalWishlists>;

/** POST /api/portal/wishes: a wish on the guest's own list. `list_name` names a new list. */
export const PortalWishInput = z.object({
  title: z.string().trim().min(1).max(300),
  notes: OptionalText(65_000).optional(),
  url: ShopUrl.optional(),
  list_name: z.string().trim().min(1).max(200).optional(),
});
export type PortalWishInput = z.input<typeof PortalWishInput>;
export type PortalWishNew = z.output<typeof PortalWishInput>;

/** PUT /api/portal/wishes/:id: only what is sent changes. */
export const PortalWishPatch = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  notes: OptionalText(65_000).optional(),
  url: ShopUrl.optional(),
});
export type PortalWishPatch = z.input<typeof PortalWishPatch>;
export type PortalWishChanges = z.output<typeof PortalWishPatch>;

export const PortalWishCreated = z.object({ id: z.number().int() });
export type PortalWishCreated = z.infer<typeof PortalWishCreated>;

// ── Family tree (see_tree) ─────────────────────────────────────────────────

/**
 * One relationship in the guest's tree: b is a's `type` (parent, stepparent, grandparent,
 * sibling, or a partner that has not ended).
 */
export const PortalTreeLink = z.object({
  a: z.string(),
  b: z.string(),
  type: z.string(),
});
export type PortalTreeLink = z.infer<typeof PortalTreeLink>;

/**
 * GET /api/portal/tree: the guest's people (`center`, by first name) and their closest
 * family (parents, grandparents, siblings, partners, children), names and pictures only,
 * never a sensitive or private person, and the relationships between them.
 */
export const PortalTree = z.object({
  center: z.array(z.string()),
  people: z.array(PortalContact),
  relationships: z.array(PortalTreeLink),
});
export type PortalTree = z.infer<typeof PortalTree>;
