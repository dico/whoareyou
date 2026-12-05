import { QueryClient } from '@tanstack/svelte-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiSend } from './client.ts';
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
  vi.stubGlobal('localStorage', fakeStorage({ token, refreshToken: 'r' }));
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
    vi.stubGlobal('localStorage', fakeStorage({ refreshToken: 'gone' }));
    stubFetch(json({ error: 'Invalid refresh token', code: 'unauthorized' }, 401));
    const error = await apiSend('DELETE', '/labels/1').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 401, code: 'unauthorized' });
    expect(session.signedOut).toBe(true);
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
