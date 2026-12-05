// Tells connected browsers *what* changed in their tenant, never the data
// (docs/v2-plan.md §4.4). The SSE route (http/routes/events.ts) registers
// connections here; this subscriber turns bus events into query keys.
import type { QueryKey, RealtimeMessage } from '../../contracts.ts';
import { on, type AppEvent } from '../bus.ts';

type Send = (message: RealtimeMessage) => void;

const byTenant = new Map<number, Set<Send>>();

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
    case 'relationship.changed':
      return [['contacts'], ['relationships']];
    case 'address.changed':
      return [['contacts'], ['addresses']];
    // People show when they were last mentioned, and person pages the newest posts
    case 'post.created':
    case 'post.updated':
    case 'post.deleted':
      return [['posts'], ['contacts']];
    case 'comment.created':
    case 'post.reactions.changed':
      return [['posts']];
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
