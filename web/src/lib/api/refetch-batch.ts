// Refetches for the realtime stream (realtime.svelte.ts): keys that come close together
// are refetched once. A save of many steps sends a message per step.
import type { QueryClient } from '@tanstack/svelte-query';
import type { QueryKey } from '#contracts';

/** Keys that arrive within this long are refetched once. */
export const BATCH_MS = 250;

/** Refetches the keys that came in the last BATCH_MS once each; everything wins over keys. */
export function refetcher(queryClient: Pick<QueryClient, 'invalidateQueries'>) {
  const pending = new Map<string, QueryKey>();
  let everything = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush() {
    timer = null;
    if (everything) void queryClient.invalidateQueries();
    else for (const key of pending.values()) void queryClient.invalidateQueries({ queryKey: key });
    everything = false;
    pending.clear();
  }
  const later = () => {
    timer ??= setTimeout(flush, BATCH_MS);
  };

  return {
    keys(keys: readonly QueryKey[]) {
      for (const key of keys) pending.set(JSON.stringify(key), key);
      later();
    },
    all() {
      everything = true;
      later();
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending.clear();
    }
  };
}
