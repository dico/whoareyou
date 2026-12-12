// Transactions with events that are sent only after commit, so nobody hears
// about a change that was rolled back (docs/conventions.md, Backend).
//
//   const post = await withTx(ctx, async (tx, emit) => {
//     const [id] = await tx('posts').insert(row);
//     emit('post.created', { postId: id });
//     return id;
//   });
import type { Knex } from 'knex';
import { db } from '../db.js';
import { eventFor, publish, type AppEvent, type EventMap, type EventType } from '../events/bus.ts';
import { parentOf, type Ctx } from './ctx.ts';

export type Emit = <K extends EventType>(type: K, data: EventMap[K]) => void;

/** Contexts that have sent at least one event (see hasEmitted). */
const emitted = new WeakSet<Ctx>();

export async function withTx<T>(
  ctx: Ctx,
  work: (tx: Knex.Transaction, emit: Emit) => Promise<T>
): Promise<T> {
  const pending: AppEvent[] = [];
  const emit: Emit = (type, data) => {
    // A generic K is not narrowed to one member of the AppEvent union
    pending.push(eventFor(ctx, type, data) as AppEvent);
  };
  const result = await db.transaction((tx) => work(tx, emit));
  if (pending.length) {
    for (let c: Ctx | undefined = ctx; c; c = parentOf(c)) emitted.add(c);
  }
  for (const event of pending) void publish(event);
  return result;
}

/**
 * Whether work done for this ctx has sent its own events. The v1 bridge
 * (events/v1-bridge.ts) then stays quiet, so a v1 route that calls a
 * service is not announced twice.
 */
export function hasEmitted(ctx: Ctx): boolean {
  return emitted.has(ctx);
}
