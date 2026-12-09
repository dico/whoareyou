// Reading notifications, rules and overrides. Writing goes through service.ts.
import { db } from '../../db.js';
import type {
  NotificationFeed,
  NotificationItem,
  NotificationOverride,
  NotificationPref
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { requireMember } from '../contacts/access.ts';
import { avatarColumn, loadCircle, toIso } from '../contacts/queries.ts';
import { visiblePosts } from '../posts/access.ts';
import { NOTIFICATION_TYPES, defaultPref, type NotificationType, type Pref } from './rules.ts';

type PrefRow = {
  type: string;
  scope: string;
  deliver_app: number | boolean;
  deliver_email: number | boolean;
  deliver_push: number | boolean;
};

const asPref = (row: PrefRow): Pref => ({
  scope: row.scope,
  deliver_app: Boolean(row.deliver_app),
  deliver_email: Boolean(row.deliver_email),
  deliver_push: Boolean(row.deliver_push)
});

/** The user's rule for one type, or the default when they never changed it. */
export async function getPref(userId: number, tenantId: number, type: string): Promise<Pref> {
  const row: PrefRow | undefined = await db('user_notification_prefs')
    .where({ user_id: userId, tenant_id: tenantId, type })
    .first('type', 'scope', 'deliver_app', 'deliver_email', 'deliver_push');
  return row ? asPref(row) : defaultPref(type);
}

/** GET /api/notifications/prefs: every type, in a fixed order. */
export async function listPrefs(anyCtx: Ctx): Promise<NotificationPref[]> {
  const ctx = requireMember(anyCtx);
  const rows: PrefRow[] = await db('user_notification_prefs')
    .where({ user_id: ctx.userId, tenant_id: ctx.tenantId })
    .select('type', 'scope', 'deliver_app', 'deliver_email', 'deliver_push');
  const byType = new Map(rows.map((r) => [r.type, asPref(r)]));
  return Object.keys(NOTIFICATION_TYPES).map((type) => ({ type, ...(byType.get(type) ?? defaultPref(type)) }));
}

/** The scopes each type allows, for the settings screen. */
export function prefMeta(): Record<string, string[]> {
  return Object.fromEntries(Object.entries(NOTIFICATION_TYPES).map(([type, def]) => [type, [...def.scopes]]));
}

/** GET /api/notifications/overrides: the user's per-person overrides. */
export async function listOverrides(anyCtx: Ctx): Promise<NotificationOverride[]> {
  const ctx = requireMember(anyCtx);
  return db('user_notification_overrides')
    .join('contacts', 'user_notification_overrides.contact_id', 'contacts.id')
    .where({
      'user_notification_overrides.user_id': ctx.userId,
      'user_notification_overrides.tenant_id': ctx.tenantId
    })
    .whereNull('contacts.deleted_at')
    .select(
      'user_notification_overrides.id',
      'user_notification_overrides.type',
      'user_notification_overrides.mode',
      'contacts.uuid as contact_uuid',
      'contacts.first_name',
      'contacts.last_name',
      avatarColumn()
    )
    .orderBy(['contacts.first_name', 'user_notification_overrides.type']);
}

/**
 * The people the user set to «Aldri» for these types, per type. «Kommer» and «Snart» leave
 * out their birthdays and yearly days too (domain/calendar/upcoming.ts): it is the user's
 * own choice not to hear about them.
 */
export async function mutedContacts(
  userId: number,
  tenantId: number,
  types: readonly NotificationType[]
): Promise<Map<NotificationType, Set<number>>> {
  const rows: { type: NotificationType; contact_id: number }[] = await db('user_notification_overrides')
    .where({ user_id: userId, tenant_id: tenantId, mode: 'never' })
    .whereIn('type', types)
    .select('type', 'contact_id');
  const muted = new Map(types.map((type) => [type, new Set<number>()]));
  for (const r of rows) muted.get(r.type)?.add(r.contact_id);
  return muted;
}

type Row = {
  id: number;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: number | boolean;
  created_at: Date | string;
};

const COLUMNS = ['id', 'type', 'title', 'body', 'link', 'is_read', 'created_at'] as const;

function item(row: Row): NotificationItem {
  return { ...row, is_read: Boolean(row.is_read), created_at: toIso(row.created_at) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTACT_LINK = /^\/contacts\/([0-9a-f-]{36})(?:[/?#]|$)/i;
const POST_TYPES = new Set(['family_post', 'family_comment']);

/** The post a notification is about: post notifications start their body with its uuid. */
export function postUuidOf(n: { type: string; body: string | null }): string | null {
  if (!POST_TYPES.has(n.type)) return null;
  const first = (n.body ?? '').split('|', 1)[0] ?? '';
  return UUID.test(first) ? first : null;
}

/** The person a notification is about: birthdays, anniversaries and reminders link to them. */
export function contactUuidOf(n: { type: string; link: string | null }): string | null {
  if (POST_TYPES.has(n.type)) return null;
  return CONTACT_LINK.exec(n.link ?? '')?.[1] ?? null;
}

/** Unread notifications looked at for the counts; more than this is not worth counting. */
const UNREAD_MAX = 500;

/**
 * GET /api/notifications/feed (v2's list and bell). The newest notifications,
 * each marked when it is about others: it names people or a post about
 * people, and none of them is close to you (closeness.ts, the same rule as
 * the timeline). Notifications about something you cannot see now (a private
 * or deleted post, a sensitive person outside sensitive mode) are left out.
 * `unread` counts the close ones, `unread_others` the rest.
 */
export async function feed(anyCtx: Ctx, limit: number): Promise<NotificationFeed> {
  const ctx = requireMember(anyCtx);
  const mine = () => db('notifications').where({ user_id: ctx.userId, tenant_id: ctx.tenantId });
  const [latest, unread, circle]: [Row[], Row[], Awaited<ReturnType<typeof loadCircle>>] = await Promise.all([
    mine().select(...COLUMNS).orderBy('created_at', 'desc').orderBy('id', 'desc').limit(limit),
    mine().where('is_read', false).select(...COLUMNS).orderBy('id', 'desc').limit(UNREAD_MAX),
    loadCircle(ctx)
  ]);

  const postUuids = [...new Set([...latest, ...unread].map(postUuidOf).filter((u) => u !== null))];
  const posts: { id: number; uuid: string; contact_id: number | null }[] = postUuids.length
    ? await db('posts')
        .modify(visiblePosts(ctx))
        .whereIn('posts.uuid', postUuids)
        .select('posts.id', 'posts.uuid', 'posts.contact_id')
    : [];
  const tagged: { post_id: number; contact_id: number }[] = posts.length
    ? await db('post_contacts')
        .whereIn(
          'post_id',
          posts.map((p) => p.id)
        )
        .select('post_id', 'contact_id')
    : [];

  const people = new Map(circle.contacts.map((c) => [c.uuid, c.id]));
  const subjectsOfPost = new Map<string, number[]>();
  for (const p of posts) {
    const ids = tagged.filter((t) => t.post_id === p.id).map((t) => t.contact_id);
    subjectsOfPost.set(p.uuid, p.contact_id === null ? ids : [p.contact_id, ...ids]);
  }
  const close = (ids: readonly number[]) => ids.length === 0 || ids.some((id) => circle.closeness.isClose(id));

  /** null: not shown. */
  const aboutOthers = (n: Row): boolean | null => {
    const postUuid = postUuidOf(n);
    if (postUuid) {
      const subjects = subjectsOfPost.get(postUuid);
      return subjects ? !close(subjects) : null;
    }
    const contactUuid = contactUuidOf(n);
    if (contactUuid) {
      const id = people.get(contactUuid);
      return id === undefined ? null : !close([id]);
    }
    return false;
  };

  let unreadClose = 0;
  let unreadOthers = 0;
  for (const n of unread) {
    const others = aboutOthers(n);
    if (others === true) unreadOthers++;
    else if (others === false) unreadClose++;
  }
  const notifications = latest.flatMap((n) => {
    const others = aboutOthers(n);
    return others === null ? [] : [{ ...item(n), about_others: others }];
  });
  return { notifications, unread: unreadClose, unread_others: unreadOthers };
}
