// Transactions with events that are sent only after commit, so nobody hears
// about a change that was rolled back (docs/v2-plan.md §4.2).
//
//   const post = await withTx(ctx, async (tx, emit) => {
//     const [id] = await tx('posts').insert(row);
//     emit('post.created', { postId: id });
//     return id;
//   });
import type { Knex } from 'knex';
import { db } from '../db.js';
import { eventFor, publish, type AppEvent, type EventMap, type EventType } from '../events/bus.ts';
import type { Ctx } from './ctx.ts';

export type Emit = <K extends EventType>(type: K, data: EventMap[K]) => void;

export async function withTx<T>(
  ctx: Ctx,
  work: (tx: Knex.Transaction, emit: Emit) => Promise<T>
): Promise<T> {
  const pending: AppEvent[] = [];
  const emit: Emit = (type, data) => {
    pending.push(eventFor(ctx, type, data));
  };
  const result = await db.transaction((tx) => work(tx, emit));
  for (const event of pending) void publish(event);
  return result;
}
