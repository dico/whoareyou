// Refetches for the realtime stream (realtime.svelte.ts): keys that come close together
// are refetched once. A save of many steps sends a message per step.
//
// Every open tab gets every change, so refetching in all of them multiplied each click by
// the number of tabs (11 Dec 2026: 30 changes in Opprydding used up 1000 requests). Now:
// - a tab that is not shown only marks the queries stale; they refetch when it is shown
//   again (refetchOnWindowFocus), once, however many changes came;
// - the tab that made the change has refetched already (the mutation's invalidates), so the
//   same keys coming back from the stream within OWN_ECHO_MS are left alone.
import type { QueryClient } from '@tanstack/svelte-query';
import type { QueryKey } from '#contracts';

/** Keys that arrive within this long are refetched once. */
export const BATCH_MS = 250;
/** How long after the tab's own write the stream's echo of it is ignored. */
export const OWN_ECHO_MS = 3000;

/** The keys this tab's own writes refetched just now, by when. */
const ownWrites = new Map<string, { key: readonly unknown[]; at: number }>();

/** Called by mutations.ts after a write refetched these keys. */
export function markOwnWrites(keys: readonly (readonly unknown[])[], now = Date.now()) {
  for (const key of keys) ownWrites.set(JSON.stringify(key), { key, at: now });
}

/** Whether `key` was refetched by this tab's own write just now (it or a key above it). */
export function isOwnEcho(key: readonly unknown[], now = Date.now()): boolean {
  for (const [id, own] of ownWrites) {
    if (now - own.at > OWN_ECHO_MS) {
      ownWrites.delete(id);
      continue;
    }
    if (own.key.length <= key.length && own.key.every((part, i) => part === key[i])) return true;
  }
  return false;
}

const pageHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/** Refetches the keys that came in the last BATCH_MS once each; everything wins over keys. */
export function refetcher(
  queryClient: Pick<QueryClient, 'invalidateQueries'>,
  hidden: () => boolean = pageHidden
) {
  const pending = new Map<string, QueryKey>();
  let everything = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush() {
    timer = null;
    // Not shown: stale only, refetched when the tab is shown again.
    const quiet = hidden() ? { refetchType: 'none' as const } : {};
    if (everything)
      void (hidden() ? queryClient.invalidateQueries(quiet) : queryClient.invalidateQueries());
    else {
      for (const key of pending.values()) {
        void queryClient.invalidateQueries({ queryKey: key, ...quiet });
      }
    }
    everything = false;
    pending.clear();
  }
  const later = () => {
    timer ??= setTimeout(flush, BATCH_MS);
  };

  return {
    keys(keys: readonly QueryKey[]) {
      const fresh = keys.filter((key) => !isOwnEcho(key));
      if (!fresh.length) return;
      for (const key of fresh) pending.set(JSON.stringify(key), key);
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
