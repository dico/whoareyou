// Tells connected browsers *what* changed in their tenant, never the data
// (docs/v2-plan.md §4.4). The SSE route (http/routes/events.ts) registers
// connections here; this subscriber turns bus events into query keys.
import type { QueryKey, RealtimeMessage } from '../../contracts.ts';
import { on, type AppEvent } from '../bus.ts';

type Send = (message: RealtimeMessage) => void;

const byTenant = new Map<number, Set<Send>>();

/**
 * Other areas whose screens show data from a v1 area: the person list and
 * person pages show relationships, groups and the latest posts.
 */
const ALSO_SHOWN_IN: Readonly<Record<string, QueryKey[]>> = {
  relationships: [['contacts']],
  companies: [['contacts']],
  addresses: [['contacts']],
  posts: [['contacts']]
};

/** The query keys a client should refetch after this event. */
export function keysFor(event: AppEvent): QueryKey[] {
  switch (event.type) {
    case 'v1.changed':
      return [[event.data.area], ...(ALSO_SHOWN_IN[event.data.area] ?? [])];
    case 'contact.created':
    case 'contact.updated':
      return [['contacts']];
    case 'relationship.changed':
      return [['contacts'], ['relationships']];
    case 'address.changed':
      return [['contacts'], ['addresses']];
    // Whether a person page shows the gift card depends on their gifts and the occasions.
    case 'gift.order.changed':
      return [['gifts'], ...event.data.contacts.map((uuid) => ['contacts', uuid, 'profile'])];
    case 'gift.event.changed':
      return [['gifts'], ['contacts']];
    case 'gift.product.changed':
    case 'gift.wishlist.changed':
    case 'gift.share.changed':
      return [['gifts']];
  }
}

/** Register a connection. Returns the function that removes it. */
export function addConnection(tenantId: number, send: Send): () => void {
  const set = byTenant.get(tenantId) ?? new Set();
  byTenant.set(tenantId, set);
  set.add(send);
  return () => {
    set.delete(send);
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
    const message: RealtimeMessage = { type: event.type, keys: keysFor(event) };
    for (const send of clients) send(message);
  });
}
