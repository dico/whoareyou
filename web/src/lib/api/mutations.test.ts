import { QueryClient } from '@tanstack/svelte-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetToken, renewToken, storeLogin } from './auth.ts';
import {
  ApiError,
  NetworkError,
  apiGet,
  apiSend,
  isNetworkError,
  onNetworkErrorText,
  retrying
} from './client.ts';
import { mutation } from './mutations.ts';
import { session } from './session.svelte.ts';

/** A token that does not expire for an hour, so no renewal happens. */
const token = `x.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600 }))}.y`;

function fakeStorage(entries: Record<string, string>): Storage {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    clear: () => map.clear(),
    key: () => null,
    get length() {
      return map.size;
    }
  };
}

type Call = { url: string; init: RequestInit };

function stubFetch(...responses: Response[]) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(responses.shift() ?? new Response(null, { status: 500 }));
  });
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  // No other tabs to tell in a test
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('localStorage', fakeStorage({}));
  vi.stubGlobal('sessionStorage', fakeStorage({}));
  storeLogin(token);
  session.signedOut = false;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiSend', () => {
  it('sends JSON with the login and parses the answer with the schema', async () => {
    const calls = stubFetch(json({ id: 7 }, 201));
    const schema = { parse: (data: unknown) => data as { id: number } };
    await expect(apiSend('POST', '/labels', { name: 'x' }, schema)).resolves.toEqual({ id: 7 });
    expect(calls[0]?.url).toBe('/api/labels');
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBe('{"name":"x"}');
    expect(calls[0]?.init.headers).toMatchObject({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    });
  });

  it('sends FormData as it is, without a JSON content type', async () => {
    const calls = stubFetch(new Response(null, { status: 204 }));
    const form = new FormData();
    form.set('file', 'x');
    await expect(apiSend('POST', '/upload', form)).resolves.toBeUndefined();
    expect(calls[0]?.init.body).toBe(form);
    expect(calls[0]?.init.headers).not.toHaveProperty('Content-Type');
  });

  it('turns an error answer into ApiError with code and fields', async () => {
    stubFetch(json({ error: 'Name is required', code: 'bad_request', fields: { name: 'x' } }, 400));
    const error = await apiSend('PUT', '/labels/1', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'bad_request', fields: { name: 'x' } });
  });

  it('marks the session signed out when the login cannot be renewed', async () => {
    forgetToken();
    stubFetch(json({ error: 'Not signed in', code: 'unauthorized' }, 401));
    const error = await apiSend('DELETE', '/labels/1').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 401, code: 'unauthorized' });
    expect(session.signedOut).toBe(true);
  });

  it('renews with the cookie and keeps the new token in memory only', async () => {
    forgetToken();
    const calls = stubFetch(json({ token }), json({ id: 1 }, 201));
    await apiSend('POST', '/labels', { name: 'x' });
    expect(calls[0]?.url).toBe('/api/auth/refresh');
    expect(calls[0]?.init.headers).toMatchObject({ 'X-Requested-With': 'fetch' });
    expect(calls[0]?.init.body).toBeUndefined();
    expect(calls[1]?.init.headers).toMatchObject({ Authorization: `Bearer ${token}` });
    expect(localStorage.length).toBe(0);
  });

  it('deletes tokens left in localStorage without sending them', async () => {
    forgetToken();
    vi.stubGlobal('localStorage', fakeStorage({ token: 'old', refreshToken: 'left-over' }));
    const calls = stubFetch(json({ token }));
    await renewToken();
    expect(calls[0]?.init.body).toBeUndefined();
    expect(JSON.stringify(calls[0]?.init)).not.toContain('left-over');
    expect(localStorage.length).toBe(0);
  });
});

describe('mutation', () => {
  type List = string[];

  function setup() {
    const client = new QueryClient();
    client.setQueryData(['labels'], ['a', 'b']);
    client.setQueryData(['other'], ['x']);
    return client;
  }

  /** Runs a mutation the way createMutation does, without a component. */
  async function run<TVars, TResult>(
    client: QueryClient,
    options: ReturnType<typeof mutation<TVars, TResult, List>>,
    vars: TVars
  ) {
    const running = client.getMutationCache().build(client, options);
    return running.execute(vars).catch((e: unknown) => e);
  }

  it('makes the named queries stale after success, and leaves the rest', async () => {
    const client = setup();
    const options = mutation(
      { fn: () => Promise.resolve('ok'), invalidates: () => [['labels']] },
      client
    );
    await run(client, options, undefined);
    expect(client.getQueryState(['labels'])?.isInvalidated).toBe(true);
    expect(client.getQueryState(['other'])?.isInvalidated).toBe(false);
  });

  it('shows the change at once and rolls it back when the server says no', async () => {
    const client = setup();
    let seenDuring: unknown;
    const options = mutation<string, unknown, List>(
      {
        fn: () => {
          seenDuring = client.getQueryData(['labels']);
          return Promise.reject(new ApiError(409, 'Taken'));
        },
        invalidates: () => [['labels']],
        optimistic: { key: ['labels'], update: (old, name) => [...(old ?? []), name] }
      },
      client
    );
    const error = await run(client, options, 'c');
    expect(error).toBeInstanceOf(ApiError);
    expect(seenDuring).toEqual(['a', 'b', 'c']);
    expect(client.getQueryData(['labels'])).toEqual(['a', 'b']);
    expect(client.getQueryState(['labels'])?.isInvalidated).toBe(true);
  });
});

describe('no answer from the server', () => {
  const OFFLINE = 'Fikk ikke kontakt. Sjekk nettet og prøv igjen.';
  const asIs = { parse: (data: unknown) => data };
  const failing = (message: string) => () => Promise.reject(new TypeError(message));

  beforeEach(() => onNetworkErrorText(() => OFFLINE));

  it('says so in words, never the browser’s «Load failed»', async () => {
    for (const message of [
      'Load failed',
      'Failed to fetch',
      'NetworkError when attempting to fetch resource.'
    ]) {
      vi.stubGlobal('fetch', failing(message));
      const sent = await apiSend('POST', '/posts', { body: 'x' }).catch((e: unknown) => e);
      expect(sent).toBeInstanceOf(NetworkError);
      expect(sent).toMatchObject({ status: 0, message: OFFLINE });
      const read = await apiGet('/posts/timeline', asIs).catch((e: unknown) => e);
      expect(read).toMatchObject({ name: 'NetworkError', message: OFFLINE });
    }
  });

  it('leaves a stopped request and an answer with an error as they are', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new DOMException('Stopped', 'AbortError')));
    const stopped = await apiGet('/posts/timeline', asIs).catch((e: unknown) => e);
    expect(isNetworkError(stopped)).toBe(false);
    expect(stopped).toMatchObject({ name: 'AbortError' });
    stubFetch(json({ error: 'Not allowed', code: 'forbidden' }, 403));
    const refused = await apiSend('POST', '/posts', {}).catch((e: unknown) => e);
    expect(isNetworkError(refused)).toBe(false);
    expect(refused).toMatchObject({ status: 403, message: 'Not allowed' });
  });

  it('tries again with the same key after no answer, and not after a refusal', async () => {
    const key = 'a'.repeat(32);
    const keys: unknown[] = [];
    let calls = 0;
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      keys.push((init.headers as Record<string, string>)['Idempotency-Key']);
      calls++;
      return calls < 3 ? failing('Load failed')() : Promise.resolve(json({ id: 1 }, 201));
    });
    const send = () => apiSend('POST', '/posts', {}, asIs, { idempotencyKey: key });
    await expect(retrying(send, [0, 0])).resolves.toEqual({ id: 1 });
    expect(keys).toEqual([key, key, key]);

    // Three times no answer: the last NetworkError is thrown
    vi.stubGlobal('fetch', failing('Load failed'));
    await expect(retrying(send, [0, 0])).rejects.toBeInstanceOf(NetworkError);

    // The server said no: once is enough
    const refused = stubFetch(json({ error: 'Too big', code: 'too_large' }, 413));
    await expect(retrying(send, [0, 0])).rejects.toMatchObject({ status: 413 });
    expect(refused).toHaveLength(1);
  });
});
