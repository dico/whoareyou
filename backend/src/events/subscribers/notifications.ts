// Who hears about new posts and comments: the one place that decides it
// (docs/v2-plan.md §4.2 and §5.1). domain/posts sends 'post.created' and
// 'comment.created' for every door (app, portal, import, API tokens), and the
// rule for the event's source says whether anyone is told. Each member's own
// settings still apply (utils/notification-prefs.js: tryCreateNotification).
// The rules are tested per source in test/api/post-notifications.test.ts.
import { db } from '../../db.js';
import type { Source } from '../../platform/ctx.ts';
import { sendDigestsForTenant } from '../../services/notification-email.js';
import { sendPortalDigestsForTenant } from '../../services/portal-notification-email.js';
import { tryCreateNotification } from '../../utils/notification-prefs.js';
import { postAudienceUserIds } from '../../utils/visibility.js';
import { on, type AppEvent } from '../bus.ts';

export type Rule = {
  /** Members who can see the post are told (family_post, family_comment). */
  readonly notify: boolean;
  /** Written by a portal guest: settings can take or leave guests' posts. */
  readonly fromGuest: boolean;
  /** Portal guests get their digest too (shared posts only). */
  readonly guestDigest: boolean;
};

/**
 * - The app and API tokens tell everyone who can see the post, guests by digest.
 * - The portal tells the family; guests do not get each other's posts.
 * - Import and timed jobs tell nobody: old posts arriving in bulk are not news.
 */
export const RULES: Readonly<Record<Source, Rule>> = {
  ui: { notify: true, fromGuest: false, guestDigest: true },
  'api-token': { notify: true, fromGuest: false, guestDigest: true },
  portal: { notify: true, fromGuest: true, guestDigest: false },
  import: { notify: false, fromGuest: false, guestDigest: false },
  system: { notify: false, fromGuest: false, guestDigest: false }
};

const PREVIEW = 120;
const COMMENT_PREVIEW = 80;

type PostRow = {
  id: number;
  uuid: string;
  body: string | null;
  visibility: string;
  circle_id: number | null;
  created_by: number | null;
  contact_id: number | null;
  author_contact_id: number | null;
  portal_guest_id: number | null;
};

async function postBy(where: Record<string, unknown>): Promise<PostRow | undefined> {
  return (await db('posts').where(where).first()) as PostRow | undefined;
}

async function contactName(id: number | null): Promise<string | null> {
  if (id === null) return null;
  const c = (await db('contacts').where({ id }).first('first_name', 'last_name')) as
    | { first_name: string; last_name: string | null }
    | undefined;
  return c ? `${c.first_name} ${c.last_name ?? ''}`.trim() : null;
}

async function userName(id: number | null, { firstOnly = false } = {}): Promise<string | null> {
  if (id === null) return null;
  const u = (await db('users').where({ id }).first('first_name', 'last_name', 'email')) as
    | { first_name: string | null; last_name: string | null; email: string | null }
    | undefined;
  if (!u) return null;
  if (firstOnly && u.first_name) return u.first_name;
  return [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.email;
}

async function guestName(id: number | null): Promise<string> {
  if (id === null) return 'Guest';
  const g = (await db('portal_guests').where({ id }).first('display_name')) as
    | { display_name: string | null }
    | undefined;
  return g?.display_name || 'Guest';
}

/** Members who can see the post, except whoever did it. */
async function audience(post: PostRow, tenantId: number, actorUserId: number | null): Promise<number[]> {
  const ids = (await postAudienceUserIds(post, tenantId)) as number[];
  return ids.filter((id) => id !== actorUserId);
}

function digests(tenantId: number, rule: Rule, post: PostRow): void {
  sendDigestsForTenant(tenantId).catch(() => {});
  // Guests have their own digest, throttled, and only about the people they were given
  if (rule.guestDigest && post.visibility === 'shared') sendPortalDigestsForTenant(tenantId).catch(() => {});
}

async function onPostCreated(event: AppEvent<'post.created'>): Promise<void> {
  const rule = RULES[event.source];
  if (!rule.notify) return;
  const post = await postBy({ uuid: event.data.uuid, tenant_id: event.tenantId });
  if (!post || post.visibility === 'private') return;

  const title = rule.fromGuest
    ? await guestName(post.portal_guest_id)
    : ((await contactName(post.author_contact_id)) ?? (await userName(event.userId)) ?? 'Someone');
  const image = (await db('post_media')
    .where({ post_id: post.id })
    .where('file_type', 'like', 'image%')
    .orderBy('sort_order')
    .first('thumbnail_path')) as { thumbnail_path: string | null } | undefined;
  // The start of the text on one line, so the bell and the digest need not fetch the post
  const preview = (post.body ?? '').replace(/\s+/g, ' ').trim().slice(0, PREVIEW);
  const about = post.contact_id
    ? ((await db('contacts').where({ id: post.contact_id }).first('uuid')) as { uuid: string } | undefined)
    : undefined;

  for (const userId of await audience(post, event.tenantId, event.userId)) {
    await tryCreateNotification(
      userId,
      event.tenantId,
      'family_post',
      {
        title,
        body: `${post.uuid}|${image?.thumbnail_path ?? ''}|${preview}`,
        link: about ? `/contacts/${about.uuid}?post=${post.uuid}` : `/?post=${post.uuid}`
      },
      { contactId: post.author_contact_id, authorUserId: event.userId, authorIsGuest: rule.fromGuest }
    );
  }
  digests(event.tenantId, rule, post);
}

async function onCommentCreated(event: AppEvent<'comment.created'>): Promise<void> {
  const rule = RULES[event.source];
  if (!rule.notify) return;
  const comment = (await db('post_comments').where({ id: event.data.commentId }).first()) as
    | { body: string; user_id: number | null; contact_id: number | null; portal_guest_id: number | null }
    | undefined;
  const post = await postBy({ uuid: event.data.postUuid, tenant_id: event.tenantId });
  if (!comment || !post) return;

  const title = rule.fromGuest
    ? await guestName(comment.portal_guest_id)
    : ((await userName(comment.user_id, { firstOnly: true })) ?? 'Someone');
  const preview = comment.body.slice(0, COMMENT_PREVIEW);

  for (const userId of await audience(post, event.tenantId, comment.user_id)) {
    await tryCreateNotification(
      userId,
      event.tenantId,
      'family_comment',
      { title, body: `${post.uuid}|${preview}`, link: `/?post=${post.uuid}` },
      {
        contactId: comment.contact_id,
        authorUserId: comment.user_id,
        authorIsGuest: rule.fromGuest,
        postAuthorUserId: post.created_by
      }
    );
  }
  digests(event.tenantId, rule, post);
}

/**
 * Who may see a post changed: notifications about it (they quote the text)
 * go from everyone outside the new audience. Their bodies start with the uuid.
 */
async function onPostUpdated(event: AppEvent<'post.updated'>): Promise<void> {
  if (!event.data.audienceChanged) return;
  const post = await postBy({ uuid: event.data.uuid, tenant_id: event.tenantId });
  if (!post) return;
  const keep = (await postAudienceUserIds(post, event.tenantId)) as number[];
  await db('notifications')
    .where({ tenant_id: event.tenantId })
    .whereIn('type', ['family_post', 'family_comment'])
    .where('body', 'like', `${post.uuid}|%`)
    .modify((q) => {
      if (keep.length) q.whereNotIn('user_id', keep);
    })
    .del();
}

export function subscribeNotifications(): () => void {
  const off = [
    on('post.created', onPostCreated),
    on('comment.created', onCommentCreated),
    on('post.updated', onPostUpdated)
  ];
  return () => off.forEach((stop) => stop());
}
