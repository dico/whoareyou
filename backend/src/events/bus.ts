// Typed in-process event bus.
// Services emit through withTx (platform/tx.ts), which publishes only after
// commit. Side effects (notifications, push, email, realtime, audit) live in
// subscribers under events/subscribers/, never in services or routes.
import type { Ctx, Source } from '../platform/ctx.ts';

/** Every event type and its data. Add a type here before emitting it. */
export type EventMap = {
  /**
   * A v1 route changed data in `area` (the first path segment after /api).
   * Coarse on purpose; sent by events/v1-bridge.ts until the area has a
   * service with its own events. Goes away with v1.
   */
  'v1.changed': { area: string };

  /** A person was added (domain/contacts). */
  'contact.created': { uuid: string };
  /** A person's own fields or contact fields changed (domain/contacts). */
  'contact.updated': { uuid: string };
  /** A person came back from the bin, and shows again everywhere (domain/contacts). */
  'contact.restored': { uuid: string };
  /** A person in the bin was deleted for good, with their links (domain/contacts). */
  'contact.purged': { uuid: string };
  /**
   * Two people were one: `merged` went to the bin, and everything about them (posts, gifts,
   * relationships, addresses …) is `kept`'s now (domain/contacts/merge.ts).
   */
  'contact.merged': { kept: string; merged: string };
  /**
   * A clean-up suggestion was set aside or brought back: «not the same person», a family
   * link that is not wanted, or «not the same group» (Innstillinger → Opprydding). Nothing
   * about the people or groups changed.
   */
  'cleanup.dismissed': { kind: 'duplicate' | 'suggestion' | 'group' };
  /** A relationship between two people was added, changed or removed (domain/relationships). */
  'relationship.changed': { uuids: readonly [string, string] };
  /** An address, or who lives there, changed (domain/addresses). */
  'address.changed': { addressId: number; uuids: readonly string[] };

  /** A user's notifications, rules or push devices changed (domain/notifications). Only that user hears it. */
  'notification.changed': { userId: number };
  /**
   * A user's own account changed: name, e-mail, language, or what an admin changed for them
   * (role, login, password, linked person, a session ended) (domain/auth). Only that user hears it.
   */
  'account.changed': { userId: number };
  /**
   * The household changed: its name, who is in it, their roles and login, trusted networks
   * or its sessions (domain/auth). The whole household hears it.
   */
  'household.changed': Record<string, never>;
  /** A group, who is in it, or whether it is followed changed (domain/groups). */
  'group.changed': { uuid: string };
  /**
   * Two groups were one: `merged` is deleted, and its members, subgroups, posts, dates and
   * gifts are `kept`'s now (Opprydding, domain/groups/merge.ts).
   */
  'group.merged': { kept: string; merged: string };
  /**
   * Gifts were added, changed or removed (domain/gifts). `contacts` are the
   * people on them, before and after the change.
   */
  'gift.order.changed': { uuids: readonly string[]; contacts: readonly string[] };
  /** An occasion, or who it is about, changed (domain/gifts). */
  'gift.event.changed': { uuid: string };
  /** A product, its shop links or its picture changed (domain/gifts). */
  'gift.product.changed': { uuid: string };
  /** A wishlist or its wishes changed (domain/gifts). `contact` is whose list it is. */
  'gift.wishlist.changed': { uuid: string; contact: string };
  /** A public wishlist link was made, changed or revoked (domain/gifts). */
  'gift.share.changed': { uuid: string };
  /** A gift note about someone changed (domain/gifts). Not whose: that is not for them to hear. */
  'gift.note.changed': Record<string, never>;
  /** A post was written (domain/posts). Notifications are decided from `source`. */
  'post.created': { uuid: string };
  /**
   * A post's text, people, date, media or audience changed, or it came back
   * from the bin. `audienceChanged`: who may see it changed.
   */
  'post.updated': { uuid: string; audienceChanged: boolean };
  /** Someone or something was tagged in a photo, or a tag was removed (domain/photos). */
  'photo.tags.changed': { uuid: string };
  /** An Infoskjerm screen was made, changed, given a new link or deleted (domain/signage). */
  'signage.changed': { uuid: string };
  /**
   * Copies of the same moment became one post: `kept` has their people, comments and
   * photos now, and `removed` went to the bin (Opprydding, domain/posts/duplicates.ts).
   */
  'post.merged': { kept: string; removed: readonly string[] };
  /** A post went to the bin or was deleted for good. */
  'post.deleted': { uuid: string };
  /** Someone commented on a post. */
  'comment.created': { postUuid: string; commentId: number };
  /** A comment was removed, or a reaction added or taken back. */
  'post.reactions.changed': { postUuid: string };
};

export type EventType = keyof EventMap;

export type AppEvent<K extends EventType = EventType> = {
  [T in K]: {
    readonly type: T;
    readonly tenantId: number;
    readonly source: Source;
    readonly userId: number | null;
    /** The browser tab that made the change (Ctx.tab), if any. */
    readonly tab?: string | null;
    readonly data: EventMap[T];
  };
}[K];

type Handler<E> = (event: E) => void | Promise<void>;

const handlers = new Map<EventType | '*', Set<Handler<AppEvent>>>();

export function eventFor<K extends EventType>(ctx: Ctx, type: K, data: EventMap[K]): AppEvent<K> {
  return {
    type,
    tenantId: ctx.tenantId,
    source: ctx.source,
    userId: ctx.userId,
    ...(ctx.tab ? { tab: ctx.tab } : {}),
    data
  } as AppEvent<K>;
}

/** Subscribe to one type, or to all with '*'. Returns the unsubscribe function. */
export function on<K extends EventType>(type: K, handler: Handler<AppEvent<K>>): () => void;
export function on(type: '*', handler: Handler<AppEvent>): () => void;
export function on(type: EventType | '*', handler: Handler<never>): () => void {
  const set = handlers.get(type) ?? new Set();
  handlers.set(type, set);
  const h = handler as Handler<AppEvent>;
  set.add(h);
  return () => set.delete(h);
}

/**
 * Hand an event to its subscribers. Never throws: a failing subscriber is
 * logged and the others still run. The publisher does not have to wait; the
 * promise is there for tests and for callers that must know it is handled.
 */
export async function publish(event: AppEvent): Promise<void> {
  const targets = [...(handlers.get(event.type) ?? []), ...(handlers.get('*') ?? [])];
  const results = await Promise.allSettled(targets.map(async (h) => h(event)));
  for (const r of results) {
    if (r.status === 'rejected') {
      console.error(`[events] subscriber failed for ${event.type}:`, r.reason);
    }
  }
}
