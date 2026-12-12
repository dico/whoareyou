// Keeps the query cache in step with the server (docs/conventions.md, Realtime):
// listens on /api/events and refetches the queries each message names.
// Messages carry no data, only which query keys changed.
//
// - The server ends the stream when the access token expires; we renew the
//   token and reconnect at once.
// - After an error (offline, server restart) we retry with backoff, and on
//   the next hello refetch everything, since messages may have been missed.
// - Signed out: wait until there is a login again (./session.svelte.ts).
// - One stream for all tabs: the tab holding the Web Lock «way-realtime» listens and passes
//   each message on (BroadcastChannel); the others only refetch. Over HTTP/1.1 Chrome allows
//   six connections to a host across all tabs, and a stream per tab used them up: with a few
//   tabs open (the Chrome extension opens one per import) nothing else got through
//   (10 Dec 2026). When that tab closes, another takes the lock and listens.
// - Keys that come close together are refetched once (a save of many steps sends many).
import type { QueryClient } from '@tanstack/svelte-query';
import { RealtimeMessage } from '#contracts';
import { SignedOutError, freshToken, renewToken } from './auth.ts';
import { markSignedOut, whenSignedIn } from './session.svelte.ts';
import { refetcher } from './refetch-batch.ts';
import { createSseParser } from './sse.ts';
import { TAB_ID } from './tab-id.ts';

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

  const refetch = refetcher(queryClient);
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;

  /** A message from the stream, here or in the tab that listens. */
  function apply(message: RealtimeMessage, missedSome: boolean) {
    realtime.recent = [{ at: Date.now(), message }, ...realtime.recent].slice(0, MAX_RECENT);
    if (message.type === 'hello') {
      if (missedSome) refetch.all();
      return;
    }
    refetch.keys(message.keys, message.tab === TAB_ID);
  }

  function handle(message: RealtimeMessage, missedSome: boolean) {
    apply(message, missedSome);
    channel?.postMessage({ kind: 'message', message, missedSome } satisfies Shared);
  }

  function setStatus(status: RealtimeStatus) {
    realtime.status = status;
    channel?.postMessage({ kind: 'status', status } satisfies Shared);
  }

  let listening = false;
  if (channel) {
    channel.onmessage = (event: MessageEvent<Shared>) => {
      const data = event.data;
      if (data.kind === 'ask') {
        if (listening)
          channel.postMessage({ kind: 'status', status: realtime.status } satisfies Shared);
      } else if (data.kind === 'status') {
        if (!listening) realtime.status = data.status;
      } else if (!listening) {
        const parsed = RealtimeMessage.safeParse(data.message);
        if (parsed.success) apply(parsed.data, data.missedSome);
      }
    };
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
      if (realtime.status !== 'open') setStatus('open');
      handle(RealtimeMessage.parse(JSON.parse(data)), missedSome);
    });
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      push(value);
    }
  }

  /** Listens until stopped. `missedSome`: refetch everything at the first hello. */
  async function stream(missedSome: boolean): Promise<void> {
    let attempt = 0;
    while (!stopped) {
      setStatus(attempt ? 'retrying' : 'connecting');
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
          setStatus('signed-out');
          await whenSignedIn();
          attempt = 0;
          continue;
        }
        setStatus('retrying');
        missedSome = true;
        await pause(backoffMs(attempt++));
      }
    }
  }

  const lead = (missedSome: boolean) => {
    listening = true;
    return stream(missedSome);
  };
  const release = new AbortController();
  if (channel && typeof navigator !== 'undefined' && navigator.locks) {
    const locks = navigator.locks;
    void (async () => {
      // Free: this tab listens. Taken: ask the tab that listens how it goes, and wait for the
      // lock until it closes. Messages may be missed in between, so the first hello after
      // taking over refetches everything.
      const got = await locks.request(LOCK, { ifAvailable: true }, async (lock) => {
        if (!lock) return false;
        await lead(false);
        return true;
      });
      if (got || stopped) return;
      channel.postMessage({ kind: 'ask' } satisfies Shared);
      await locks.request(LOCK, { signal: release.signal }, () => lead(true));
    })().catch(() => {});
  } else {
    void lead(false);
  }

  return () => {
    stopped = true;
    release.abort();
    abort?.abort();
    wake?.();
    channel?.close();
    refetch.stop();
    window.removeEventListener('online', onOnline);
  };
}

const LOCK = 'way-realtime';
const CHANNEL = 'way-realtime';
/** What the listening tab tells the others. */
type Shared =
  | { kind: 'message'; message: RealtimeMessage; missedSome: boolean }
  | { kind: 'status'; status: RealtimeStatus }
  /** A tab that does not listen asks for the status. */
  | { kind: 'ask' };
