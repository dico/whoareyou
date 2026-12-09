import { z } from 'zod';
import { Timestamp } from './common.ts';

/**
 * One notification. `title` and `body` follow a format per type, which the app
 * turns into a sentence (web lib/domain/notifications.ts):
 * - birthday: title = name, body = "contact uuid|age" (just the uuid without a birth year, and in older ones)
 * - anniversary: title = name, body = "contact uuid|event type|years"
 * - reminder: title = the reminder, body = contact uuid or ''
 * - memory: title = years ago, body = "count|thumbnail|post uuid"
 * - family_post: title = who wrote it, body = "post uuid|thumbnail|preview"
 * - family_comment: title = who wrote it, body = "post uuid|preview"
 * `link` is a path in the app (v1's paths, which v2 keeps).
 */
export const NotificationItem = z.object({
  id: z.number().int(),
  type: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  link: z.string().nullable(),
  is_read: z.boolean(),
  created_at: Timestamp
});
export type NotificationItem = z.infer<typeof NotificationItem>;

/**
 * GET /api/notifications/feed?limit (v2's list and bell). `about_others`: it is
 * about people, and none of them is close to you (family and those you
 * follow), as in the timeline. Notifications about something you cannot see
 * now are left out. `unread` counts the close ones, `unread_others` the rest.
 */
export const NotificationFeed = z.object({
  notifications: z.array(NotificationItem.extend({ about_others: z.boolean() })),
  unread: z.number().int(),
  unread_others: z.number().int()
});
export type NotificationFeed = z.infer<typeof NotificationFeed>;
export type NotificationFeedItem = NotificationFeed['notifications'][number];

/** POST /api/notifications/mark-read: these ids, or all unread when left out or empty. */
export const MarkNotificationsRead = z.object({
  ids: z.array(z.coerce.number().int().positive()).optional()
});
export type MarkNotificationsRead = z.infer<typeof MarkNotificationsRead>;

/**
 * A user's rule for one type. `scope` says about whom: 'none', 'all', and per
 * type 'favorites' (shown as «Nære»: family and those you follow), 'family' /
 * 'guests' / 'both' (who wrote the post), 'my_posts' / 'all_posts'.
 */
export const NotificationPref = z.object({
  type: z.string(),
  scope: z.string(),
  deliver_app: z.boolean(),
  deliver_email: z.boolean(),
  deliver_push: z.boolean()
});
export type NotificationPref = z.infer<typeof NotificationPref>;

/** GET /api/notifications/prefs: every type, and the scopes each one allows. */
export const NotificationPrefs = z.object({
  prefs: z.array(NotificationPref),
  meta: z.record(z.string(), z.array(z.string()))
});
export type NotificationPrefs = z.infer<typeof NotificationPrefs>;

/** PUT /api/notifications/prefs/:type: only what is sent changes. */
export const NotificationPrefPatch = z.object({
  scope: z.string().min(1).optional(),
  deliver_app: z.boolean().optional(),
  deliver_email: z.boolean().optional(),
  deliver_push: z.boolean().optional()
});
export type NotificationPrefPatch = z.infer<typeof NotificationPrefPatch>;

/** The answer to PUT /api/notifications/prefs/:type. */
export const NotificationPrefSaved = z.object({ pref: NotificationPref });
export type NotificationPrefSaved = z.infer<typeof NotificationPrefSaved>;

export const OverrideMode = z.enum(['always', 'never']);
export type OverrideMode = z.infer<typeof OverrideMode>;

/** One per-person override: always or never notify about this person for this type. */
export const NotificationOverride = z.object({
  id: z.number().int(),
  type: z.string(),
  mode: OverrideMode,
  contact_uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  /** Thumbnail path of the primary photo, under /uploads. */
  avatar: z.string().nullable()
});
export type NotificationOverride = z.infer<typeof NotificationOverride>;

/** GET /api/notifications/overrides */
export const NotificationOverrides = z.object({ overrides: z.array(NotificationOverride) });
export type NotificationOverrides = z.infer<typeof NotificationOverrides>;

/** POST /api/notifications/overrides: adds the override, or changes the one for that person and type. */
export const NotificationOverrideInput = z.object({
  contact_uuid: z.string().min(1),
  type: z.string().min(1),
  mode: OverrideMode
});
export type NotificationOverrideInput = z.infer<typeof NotificationOverrideInput>;

/** The answer to POST /api/notifications/overrides: the override's id (to remove it again). */
export const NotificationOverrideSaved = z.object({ id: z.number().int() });
export type NotificationOverrideSaved = z.infer<typeof NotificationOverrideSaved>;

/** GET /api/notifications/push/vapid-key: the public key a browser subscribes with. */
export const VapidKey = z.object({ publicKey: z.string() });
export type VapidKey = z.infer<typeof VapidKey>;

/** POST /api/notifications/push/subscribe: what PushSubscription.toJSON() gives. */
export const PushSubscriptionInput = z.object({
  endpoint: z.string().regex(/^https:\/\//).max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(255), auth: z.string().min(1).max(255) })
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInput>;

/** POST /api/notifications/push/unsubscribe */
export const PushUnsubscribeInput = z.object({ endpoint: z.string().min(1) });
export type PushUnsubscribeInput = z.infer<typeof PushUnsubscribeInput>;
