// Tells connected browsers *what* changed in their tenant, never the data
// (docs/conventions.md, Realtime). The SSE route (http/routes/events.ts) registers
// connections here; this subscriber turns bus events into query keys.
import type { QueryKey, RealtimeMessage } from '../../contracts.ts';
import { on, type AppEvent } from '../bus.ts';

type Send = (message: RealtimeMessage) => void;
type Connection = { readonly userId: number | null; readonly send: Send };

const byTenant = new Map<number, Set<Connection>>();

/**
 * Other areas whose screens show data from a v1 area: the person list and
 * person pages show relationships, groups and the latest posts, and «Snart»
 * on the home page shows gift status and yearly life events.
 */
const ALSO_SHOWN_IN: Readonly<Record<string, QueryKey[]>> = {
  relationships: [['contacts']],
  companies: [['contacts']],
  addresses: [['contacts']],
  posts: [['contacts']],
  gifts: [['contacts', 'upcoming']],
  'life-events': [['contacts', 'upcoming']]
};

/** The query keys a client should refetch after this event. */
export function keysFor(event: AppEvent): QueryKey[] {
  switch (event.type) {
    case 'v1.changed':
      return [[event.data.area], ...(ALSO_SHOWN_IN[event.data.area] ?? [])];
    case 'contact.created':
    case 'contact.updated':
      return [['contacts']];
    // Back from the bin or gone for good: the person shows (or not) in the tree, groups,
    // posts and on the map too. The bin lists are under ['contacts'] and ['posts'].
    case 'contact.restored':
    case 'contact.purged':
      return [['contacts'], ['relationships'], ['companies'], ['posts'], ['addresses']];
    // Everything about the one who went is the other's now: posts, gifts, groups, labels,
    // where they live, and the member they are (the household list and /auth/me).
    case 'contact.merged':
      return [
        ['contacts'],
        ['relationships'],
        ['companies'],
        ['posts'],
        ['addresses'],
        ['gifts'],
        ['labels'],
        ['reminders'],
        ['household'],
        ['me']
      ];
    // The clean-up lists are under ['contacts', 'cleanup']
    case 'cleanup.dismissed':
      return [['contacts', 'cleanup']];
    case 'relationship.changed':
      return [['contacts'], ['relationships']];
    case 'address.changed':
      return [['contacts'], ['addresses']];
    // «Aldri» for someone's birthday or yearly day leaves it out of «Snart» and «Kommer» too.
    case 'notification.changed':
      return [['notifications'], ['contacts', 'upcoming']];
    case 'account.changed':
      return [['me'], ['account']];
    // The name is in /auth/me and the household switcher; members are «dere» in gifts.
    case 'household.changed':
      return [['household'], ['me'], ['account', 'tenants'], ['gifts', 'family']];
    case 'group.changed':
      // The group list and pages are under ['contacts'] too: they show people.
      return [['contacts'], ['companies']];
    // The one that went is gone from lists, people's pages, posts and gift plans.
    case 'group.merged':
      return [['contacts'], ['companies'], ['posts'], ['gifts']];
    // Whether a person page shows the gift card depends on their gifts and the occasions.
    case 'gift.order.changed':
      // «Snart» on Hjem (['contacts', 'upcoming']) shows how many gifts are ready, and person
      // pages whether to show the gift card. Not which person: every member hears this, and
      // a key with the recipient's uuid would tell them a surprise for them changed
      // (docs/security-access.md «Gifts are secret from their recipients»).
      return [['gifts'], ['contacts']];
    case 'gift.event.changed':
      return [['gifts'], ['contacts']];
    case 'gift.product.changed':
    case 'gift.wishlist.changed':
    case 'gift.share.changed':
    case 'gift.note.changed':
      return [['gifts']];
    case 'signage.changed':
      return [['signage']];
    // The photo's tags, and the person pages that show the photos they are tagged in
    case 'photo.tags.changed':
      return [['photo-tags'], ['contacts'], ['posts', 'gallery']];
    // People show when they were last mentioned, and person pages the newest posts
    case 'post.created':
    case 'post.updated':
    case 'post.deleted':
    case 'post.merged':
      return [['posts'], ['contacts']];
    case 'comment.created':
    case 'post.reactions.changed':
      return [['posts']];
  }
}

/** The one user an event is for, or null when the whole family may hear it. */
export function onlyFor(event: AppEvent): number | null {
  switch (event.type) {
    case 'notification.changed':
    case 'account.changed':
      return event.data.userId;
    default:
      return null;
  }
}

/**
 * Register a connection for a signed-in user (null: the tenant only, as in
 * tests). Returns the function that removes it.
 */
export function addConnection(tenantId: number, send: Send, userId: number | null = null): () => void {
  const set = byTenant.get(tenantId) ?? new Set();
  byTenant.set(tenantId, set);
  const connection: Connection = { userId, send };
  set.add(connection);
  return () => {
    set.delete(connection);
    if (!set.size) byTenant.delete(tenantId);
  };
}

export function connectionCount(): number {
  let n = 0;
  for (const set of byTenant.values()) n += set.size;
  return n;
}

export function subscribeRealtime(): () => void {
  return on('*', (event) => {
    const clients = byTenant.get(event.tenantId);
    if (!clients) return;
    const message: RealtimeMessage = {
      type: event.type,
      keys: keysFor(event),
      ...(event.tab ? { tab: event.tab } : {})
    };
    const userId = onlyFor(event);
    for (const client of clients) {
      if (userId === null || client.userId === userId) client.send(message);
    }
  });
}
