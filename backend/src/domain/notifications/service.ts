// The only code that writes to the notification tables (domain/ownership.ts):
// the notifications themselves, each user's rules and overrides, and push
// devices. v1's routes call these too. Every write tells that user's open
// screens (and only theirs) through 'notification.changed'.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { NotificationOverrideInput, NotificationPrefPatch, PushSubscriptionInput } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { systemCtx } from '../../platform/ctx.ts';
import { AppError, NotFoundError } from '../../platform/errors.ts';
import { allowedUrl } from '../../platform/remote-image.ts';
import { withTx } from '../../platform/tx.ts';
import { requireMember, visibleContacts } from '../contacts/access.ts';
import { loadCircle } from '../contacts/queries.ts';
import { getPref } from './queries.ts';
import { decide, isNotificationType, isValidScope, needsCloseness, type Decision, type Override } from './rules.ts';

/** What the notification says. `body` and `link` follow v1's formats per type (notification-generate.js). */
export type NotificationRow = { title: string; body?: string | null; link?: string | null };

export type FilterArgs = {
  /** The person it is about: overrides and «Nære» look at this one. */
  contactId?: number | null;
  authorUserId?: number | null;
  authorIsGuest?: boolean;
  postAuthorUserId?: number | null;
};

/**
 * Whether `contactId` is close to the user (closeness.ts), as the user sees the
 * family. Sensitive people count: sensitive mode is about what a screen shows,
 * not about who the user wants to hear about.
 */
async function isCloseTo(userId: number, tenantId: number, contactId: number): Promise<boolean> {
  const ctx = { ...systemCtx(tenantId), actor: 'user' as const, userId, showSensitive: true };
  const { closeness } = await loadCircle(ctx);
  return closeness.isClose(contactId);
}

async function overrideFor(userId: number, tenantId: number, contactId: number, type: string) {
  const row: { mode: Override } | undefined = await db('user_notification_overrides')
    .where({ user_id: userId, tenant_id: tenantId, contact_id: contactId, type })
    .first('mode');
  return row?.mode ?? null;
}

/** Whether a notification of `type` should reach `userId`, and through which channels. */
export async function shouldNotify(
  userId: number,
  tenantId: number,
  type: string,
  args: FilterArgs = {}
): Promise<Decision> {
  const contactId = args.contactId ?? null;
  const aboutSomeone = contactId !== null;
  const [pref, override] = await Promise.all([
    getPref(userId, tenantId, type),
    aboutSomeone ? overrideFor(userId, tenantId, contactId, type) : null
  ]);
  const close =
    contactId !== null && needsCloseness(pref, override, aboutSomeone)
      ? await isCloseTo(userId, tenantId, contactId)
      : false;
  return decide({
    userId,
    pref,
    override,
    aboutSomeone,
    close,
    authorUserId: args.authorUserId ?? null,
    authorIsGuest: args.authorIsGuest ?? false,
    postAuthorUserId: args.postAuthorUserId ?? null
  });
}

/**
 * The one way a notification is made. Checks the user's rules first; nothing
 * happens when they say no or when the app channel is off. Push goes out at
 * once if the user wants it (fire and forget); e-mail waits for the digest.
 * Returns the new id, or null.
 */
export async function tryCreateNotification(
  userId: number,
  tenantId: number,
  type: string,
  row: NotificationRow,
  args: FilterArgs = {}
): Promise<number | null> {
  const decision = await shouldNotify(userId, tenantId, type, args);
  if (!decision.fire || !decision.deliver_app) return null;
  const id = await withTx(systemCtx(tenantId), async (tx, emit) => {
    const [newId] = await tx('notifications').insert({
      user_id: userId,
      tenant_id: tenantId,
      type,
      ...row,
      is_read: false
    });
    emit('notification.changed', { userId });
    return newId as number;
  });
  if (decision.deliver_push) {
    // Imported late: the push service imports this area's rules.
    import('../../services/notification-push.js')
      .then(({ sendPushToUser, payloadFromNotification }) =>
        sendPushToUser(userId, tenantId, payloadFromNotification({ id, type, ...row })).catch(() => {})
      )
      .catch(() => {});
  }
  return id;
}

/**
 * A security alert (security-alerts.ts decides who and when). Not subject to the user's
 * rules: an admin cannot turn these off. In the app (title: the kind, body: its words as
 * JSON, for web's describeNotification), and as push with `text`, the alert in the user's
 * language. Returns the new id.
 */
export async function createSecurityNotification(
  userId: number,
  tenantId: number,
  row: { kind: string; params: Record<string, string | number>; link: string },
  text: { title: string; body: string }
): Promise<number> {
  const id = await withTx(systemCtx(tenantId), async (tx, emit) => {
    const [newId] = await tx('notifications').insert({
      user_id: userId,
      tenant_id: tenantId,
      type: 'security',
      title: row.kind,
      body: JSON.stringify(row.params),
      link: row.link,
      is_read: false
    });
    emit('notification.changed', { userId });
    return newId as number;
  });
  import('../../services/notification-push.js')
    .then(({ sendPushToUser }) =>
      sendPushToUser(userId, tenantId, { title: text.title, body: text.body, url: row.link, tag: `security-${id}` }).catch(
        () => {}
      )
    )
    .catch(() => {});
  return id;
}

/**
 * Who may see a post changed: notifications about it (family_post and
 * family_comment quote its text, and their bodies start with its uuid) go from
 * every user outside `keep`. Each user who lost one hears about it.
 */
export async function removePostNotifications(
  tenantId: number,
  postUuid: string,
  keep: readonly number[]
): Promise<void> {
  await withTx(systemCtx(tenantId), async (tx, emit) => {
    const about = () =>
      tx('notifications')
        .where({ tenant_id: tenantId })
        .whereIn('type', ['family_post', 'family_comment'])
        .where('body', 'like', `${postUuid}|%`)
        .modify((q) => {
          if (keep.length) q.whereNotIn('user_id', keep);
        });
    const users: { user_id: number }[] = await about().distinct('user_id');
    if (!users.length) return;
    await about().del();
    for (const { user_id } of users) emit('notification.changed', { userId: user_id });
  });
}

/** POST /api/notifications/mark-read: these, or all of the user's unread ones. */
export async function markRead(anyCtx: Ctx, ids?: readonly number[]): Promise<void> {
  const ctx = requireMember(anyCtx);
  await withTx(ctx, async (tx, emit) => {
    const q = tx('notifications').where({ user_id: ctx.userId, tenant_id: ctx.tenantId, is_read: false });
    if (ids?.length) q.whereIn('id', ids);
    await q.update({ is_read: true, read_at: tx.fn.now() });
    emit('notification.changed', { userId: ctx.userId });
  });
}

/** PUT /api/notifications/prefs/:type: only what is sent changes. */
export async function setPref(anyCtx: Ctx, type: string, patch: NotificationPrefPatch) {
  const ctx = requireMember(anyCtx);
  if (!isNotificationType(type)) throw new AppError(`Unknown notification type: ${type}`, 400);
  if (patch.scope !== undefined && !isValidScope(type, patch.scope)) {
    throw new AppError(`Invalid scope '${patch.scope}' for type '${type}'`, 400, {
      code: 'validation',
      fields: { scope: 'Invalid scope' }
    });
  }
  const where = { user_id: ctx.userId, tenant_id: ctx.tenantId, type };
  return withTx(ctx, async (tx, emit) => {
    const existing = await tx('user_notification_prefs').where(where).first('id');
    const changes = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    if (existing) {
      await tx('user_notification_prefs')
        .where({ id: existing.id })
        .update({ ...changes, updated_at: tx.fn.now() });
    } else {
      const current = await getPref(ctx.userId, ctx.tenantId, type);
      await tx('user_notification_prefs').insert({ ...where, ...current, ...changes });
    }
    emit('notification.changed', { userId: ctx.userId });
    return tx('user_notification_prefs').where(where).first();
  });
}

/** The contact an override is about: one the user can see. */
async function overrideContact(ctx: Ctx, uuid: string): Promise<number> {
  const contact = await db('contacts').modify(visibleContacts(ctx)).where('contacts.uuid', uuid).first('contacts.id');
  if (!contact) throw new NotFoundError('Contact not found');
  return contact.id as number;
}

/** POST /api/notifications/overrides: adds or changes the user's override for one person and type. */
export async function setOverride(anyCtx: Ctx, input: NotificationOverrideInput) {
  const ctx = requireMember(anyCtx);
  if (!isNotificationType(input.type)) throw new AppError('Unknown notification type', 400);
  const contactId = await overrideContact(ctx, input.contact_uuid);
  const where = { user_id: ctx.userId, tenant_id: ctx.tenantId, contact_id: contactId, type: input.type };
  return withTx(ctx, async (tx, emit) => {
    const existing = await tx('user_notification_overrides').where(where).first('id');
    emit('notification.changed', { userId: ctx.userId });
    if (existing) {
      await tx('user_notification_overrides')
        .where({ id: existing.id })
        .update({ mode: input.mode, updated_at: tx.fn.now() });
      return { id: existing.id as number, created: false };
    }
    const [id] = await tx('user_notification_overrides').insert({ ...where, mode: input.mode });
    return { id: id as number, created: true };
  });
}

/** DELETE /api/notifications/overrides/:id */
export async function removeOverride(anyCtx: Ctx, id: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  await withTx(ctx, async (tx, emit) => {
    const deleted = await tx('user_notification_overrides')
      .where({ id, user_id: ctx.userId, tenant_id: ctx.tenantId })
      .del();
    if (!deleted) throw new NotFoundError('Override not found');
    emit('notification.changed', { userId: ctx.userId });
  });
}

/** POST /api/notifications/push/subscribe: one row per user and browser. */
export async function subscribePush(anyCtx: Ctx, input: PushSubscriptionInput, userAgent: string) {
  const ctx = requireMember(anyCtx);
  // Refused here too, not only when something is sent: an address inside the local network.
  allowedUrl(input.endpoint);
  const where = { user_id: ctx.userId, tenant_id: ctx.tenantId, endpoint: input.endpoint };
  const keys = { p256dh: input.keys.p256dh, auth: input.keys.auth, user_agent: userAgent.slice(0, 255) };
  return withTx(ctx, async (tx: Knex.Transaction, emit) => {
    const existing = await tx('push_subscriptions').where(where).first('id');
    emit('notification.changed', { userId: ctx.userId });
    if (existing) {
      await tx('push_subscriptions')
        .where({ id: existing.id })
        .update({ ...keys, last_used_at: tx.fn.now() });
      return { id: existing.id as number, created: false };
    }
    const [id] = await tx('push_subscriptions').insert({ ...where, ...keys });
    return { id: id as number, created: true };
  });
}

/** POST /api/notifications/push/unsubscribe: only the user's own rows. */
export async function unsubscribePush(anyCtx: Ctx, endpoint: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  await withTx(ctx, async (tx, emit) => {
    await tx('push_subscriptions').where({ user_id: ctx.userId, tenant_id: ctx.tenantId, endpoint }).del();
    emit('notification.changed', { userId: ctx.userId });
  });
}
