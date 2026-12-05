// Keeps the query cache in step with the server (docs/v2-plan.md §4.4):
// listens on /api/events and refetches the queries each message names.
// Messages carry no data, only which query keys changed.
//
// - The server ends the stream when the access token expires; we renew the
//   token and reconnect at once.
// - After an error (offline, server restart) we retry with backoff, and on
//   the next hello refetch everything, since messages may have been missed.
// - Signed out: wait until there is a login again (./session.svelte.ts).
import type { QueryClient } from '@tanstack/svelte-query';
import { RealtimeMessage } from '#contracts';
import { SignedOutError, freshToken, renewToken } from './auth.ts';
import { markSignedOut, whenSignedIn } from './session.svelte.ts';
import { createSseParser } from './sse.ts';

export type RealtimeStatus = 'connecting' | 'open' | 'retrying' | 'signed-out';

type RealtimeState = {
  status: RealtimeStatus;
  /** The latest messages, newest first (for the status display while v2 is built). */
  recent: { at: number; message: RealtimeMessage }[];
};

/** Read by the UI; written only here. */
export const realtime: RealtimeState = $state({ status: 'connecting', recent: [] });

const MAX_RECENT = 5;
/** A stream that ends sooner than this did not really work (a proxy closing it): back off. */
const MIN_STREAM_MS = 10_000;

export function backoffMs(attempt: number): number {
  const base = Math.min(30_000, 1000 * 2 ** attempt);
  return base / 2 + Math.random() * (base / 2);
}

/** Starts listening. Returns the function that stops it. */
export function startRealtime(queryClient: QueryClient): () => void {
  let stopped = false;
  let abort: AbortController | null = null;
  let wake: (() => void) | null = null;

  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(done, ms);
      function done() {
        clearTimeout(timer);
        wake = null;
        resolve();
      }
      wake = done;
    });

  // Coming back online: retry now instead of waiting out the backoff.
  const onOnline = () => wake?.();
  window.addEventListener('online', onOnline);

  function handle(message: RealtimeMessage, missedSome: boolean) {
    realtime.recent = [{ at: Date.now(), message }, ...realtime.recent].slice(0, MAX_RECENT);
    if (message.type === 'hello') {
      if (missedSome) void queryClient.invalidateQueries();
      return;
    }
    for (const key of message.keys) void queryClient.invalidateQueries({ queryKey: key });
  }

  async function listen(missedSome: boolean): Promise<void> {
    abort = new AbortController();
    const send = (token: string) =>
      fetch('/api/events', {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: abort?.signal ?? null
      });
    let res = await send(await freshToken());
    if (res.status === 401) res = await send(await renewToken());
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

    const push = createSseParser((data) => {
      realtime.status = 'open';
      handle(RealtimeMessage.parse(JSON.parse(data)), missedSome);
    });
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      push(value);
    }
  }

  void (async () => {
    let attempt = 0;
    let missedSome = false;
    while (!stopped) {
      realtime.status = attempt ? 'retrying' : 'connecting';
      const started = Date.now();
      try {
        await listen(missedSome);
        missedSome = false;
        if (Date.now() - started < MIN_STREAM_MS) {
          // Ended at once, again and again: wait longer each time instead of hammering.
          await pause(backoffMs(attempt++));
        } else {
          // The server ended the stream (token expiry): reconnect right away.
          attempt = 0;
        }
      } catch (err) {
        if (stopped) return;
        if (err instanceof SignedOutError) {
          markSignedOut();
          realtime.status = 'signed-out';
          await whenSignedIn();
          attempt = 0;
          continue;
        }
        realtime.status = 'retrying';
        missedSome = true;
        await pause(backoffMs(attempt++));
      }
    }
  })();

  return () => {
    stopped = true;
    abort?.abort();
    wake?.();
    window.removeEventListener('online', onOnline);
  };
}
