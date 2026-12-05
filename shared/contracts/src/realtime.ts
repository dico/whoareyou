import { z } from 'zod';

/** A TanStack Query key, or the start of one: ["contacts"], ["contact", "<uuid>", "posts"]. */
export const QueryKey = z.array(z.union([z.string(), z.number()]));
export type QueryKey = z.infer<typeof QueryKey>;

/**
 * One message on GET /api/events (Server-Sent Events, default "message" event).
 * It says *what* changed, never the data: the client refetches through the
 * normal API, where visibility rules apply (docs/v2-plan.md §4.4).
 *
 * - type "hello": sent first on every connection. After a reconnect the client
 *   refetches everything it shows, since it may have missed messages.
 * - any other type: an event from the server's bus; refetch queries that start
 *   with one of `keys`.
 */
export const RealtimeMessage = z.object({
  type: z.string(),
  keys: z.array(QueryKey)
});
export type RealtimeMessage = z.infer<typeof RealtimeMessage>;
