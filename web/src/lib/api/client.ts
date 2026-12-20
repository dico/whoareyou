// The only place in web/ that calls the API (ESLint keeps fetch inside lib/api).
// Pages and components read through queries in ./queries and write through
// mutations there. Every call carries the access token (./auth.ts, kept in memory) and is
// retried once with a renewed token on 401. A call that gets no answer at all fails with a
// NetworkError, whose message is said in words, never the browser's «Load failed».
import { ApiErrorBody, type ErrorCode } from '#contracts';
import { SignedOutError, freshToken, renewToken } from './auth.ts';
import { markSignedOut } from './session.svelte.ts';
import { TAB_ID } from './tab-id.ts';

/** Anything with a zod-style parse, so callers need no direct zod import. */
export type Schema<T> = { parse: (data: unknown) => T };

export class ApiError extends Error {
  readonly status: number;
  /** From the body; missing on the few responses outside the error middleware. */
  readonly code: ErrorCode | undefined;
  readonly fields: Readonly<Record<string, string>> | undefined;

  constructor(
    status: number,
    message: string,
    extra: { code?: ErrorCode; fields?: Record<string, string> } = {}
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = extra.code;
    this.fields = extra.fields;
  }
}

let networkText = () => 'Could not connect. Check your connection and try again.';

/** The words for a NetworkError, in the user's language (set by the layout: lib/api has no UI). */
export function onNetworkErrorText(text: () => string): void {
  networkText = text;
}

/**
 * No answer came: no network, the connection dropped, or the server could not be reached.
 * fetch says so with a TypeError in the browser's words («Load failed» in Safari, «Failed to
 * fetch» in Chrome, «NetworkError when attempting to fetch resource.» in Firefox); this says
 * it in the user's. Status 0, as there was no answer.
 */
export class NetworkError extends ApiError {
  constructor(cause?: unknown) {
    super(0, networkText());
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

/** Whether `error` is a request that got no answer (not one that was stopped on purpose). */
export function isNetworkError(error: unknown): boolean {
  if (error instanceof NetworkError) return true;
  if (error instanceof DOMException && error.name === 'AbortError') return false;
  return error instanceof TypeError;
}

/** Runs a request, with the browser's network failures as NetworkError (also ./portal.ts). */
export async function reach<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw isNetworkError(error) && !(error instanceof NetworkError)
      ? new NetworkError(error)
      : error;
  }
}

/** Error bodies are { error: message, code?, fields? } (shared/contracts/src/errors.ts). */
export function errorFrom(status: number, body: unknown): ApiError {
  const parsed = ApiErrorBody.safeParse(body);
  if (!parsed.success) return new ApiError(status, `HTTP ${status}`);
  const { error, ...extra } = parsed.data;
  return new ApiError(status, error, extra);
}

/** A `.` or `..` segment (also as %2e, which URLs read as a dot), or a backslash (read as `/`). */
const LEAVES_PATH = /(?:^|[/\\])(?:\.|%2e){1,2}(?:[/\\?#]|$)|\\/i;

/**
 * The URL of an API path. Paths are built from route params and data
 * (`/contacts/${uuid}`), so a value like `../auth/sessions` must not reach another
 * endpoint with the user's login: a path that climbs out, or has a raw `#`, is refused
 * before anything is sent. Values in a path are UUIDs and ids (src/params), and text in a
 * query is encoded with encodeURIComponent.
 */
export function apiUrl(path: string): string {
  const [route = ''] = path.split('?', 1);
  if (!path.startsWith('/') || path.includes('#') || LEAVES_PATH.test(route)) {
    throw new ApiError(400, 'Invalid API path', { code: 'bad_request' });
  }
  return `/api${path}`;
}

type Init = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

async function authorized(path: string, init: Init): Promise<Response> {
  const url = apiUrl(path);
  const send = (token: string) =>
    fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}`, 'X-Way-Tab': TAB_ID }
    });
  try {
    const res = await send(await freshToken());
    return res.status === 401 ? await send(await renewToken()) : res;
  } catch (err) {
    if (err instanceof SignedOutError) {
      markSignedOut();
      throw new ApiError(401, err.message, { code: 'unauthorized' });
    }
    throw err;
  }
}

/** The JSON body of an answer, or undefined when there is none (also ./portal.ts). */
export async function bodyOf(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Read. Used by the queries in ./queries; the schema checks the response against the contract. */
export async function apiGet<T>(
  path: string,
  schema: Schema<T>,
  options: { signal?: AbortSignal } = {}
): Promise<T> {
  const { res, body } = await reach(async () => {
    const res = await authorized(path, {
      headers: { Accept: 'application/json' },
      signal: options.signal
    });
    return { res, body: await bodyOf(res) };
  });
  if (!res.ok) throw errorFrom(res.status, body);
  return schema.parse(body);
}

/**
 * Read without the login, for the pages anyone with a link may open (a shared wishlist,
 * routes/(public)). Nothing is sent that says who is looking.
 */
export async function publicGet<T>(
  path: string,
  schema: Schema<T>,
  options: { signal?: AbortSignal } = {}
): Promise<T> {
  const { res, body } = await reach(async () => {
    const res = await fetch(apiUrl(path), {
      headers: { Accept: 'application/json' },
      signal: options.signal
    });
    return { res, body: await bodyOf(res) };
  });
  if (!res.ok) throw errorFrom(res.status, body);
  return schema.parse(body);
}

export type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** For a write that may be sent again: the server answers a repeat with the first answer. */
export type SendOptions = { idempotencyKey?: string };

/**
 * Write. Used by the mutations in ./queries (see ./mutations.ts). A plain object is sent as
 * JSON, FormData as it is (uploads). Without a schema the response body is ignored.
 */
export async function apiSend(method: Method, path: string, body?: unknown): Promise<void>;
export async function apiSend<T>(
  method: Method,
  path: string,
  body: unknown,
  schema: Schema<T>,
  options?: SendOptions
): Promise<T>;
export async function apiSend<T>(
  method: Method,
  path: string,
  body?: unknown,
  schema?: Schema<T>,
  options: SendOptions = {}
): Promise<T | undefined> {
  const isForm = body instanceof FormData;
  const { res, parsed } = await reach(async () => {
    const res = await authorized(path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined || isForm ? {} : { 'Content-Type': 'application/json' }),
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {})
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body)
    });
    return { res, parsed: await bodyOf(res) };
  });
  if (!res.ok) throw errorFrom(res.status, parsed);
  return schema ? schema.parse(parsed) : undefined;
}

/**
 * A random key for Idempotency-Key, `length` hex digits. crypto.randomUUID is only there on
 * https and localhost; getRandomValues works on the dev server's http too.
 */
export function newKey(length = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(Math.ceil(length / 2)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length);
}

/**
 * Runs `send` again when it gets no answer (NetworkError), after each pause in `pauses`
 * (two tries more by default). Only for writes the server cannot do twice: reads, or writes
 * with an Idempotency-Key. Any other error, or the last NetworkError, is thrown.
 */
export async function retrying<T>(
  send: () => Promise<T>,
  pauses: readonly number[] = [1000, 3000]
): Promise<T> {
  for (const pause of pauses) {
    try {
      return await send();
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      await new Promise((done) => setTimeout(done, pause));
    }
  }
  return send();
}

/** Reads a file (a picture) with the login, as a Blob; errors are ApiErrors. */
export async function apiBlob(path: string, options: { signal?: AbortSignal } = {}): Promise<Blob> {
  return reach(async () => {
    const res = await authorized(path, { signal: options.signal });
    if (!res.ok) throw errorFrom(res.status, await bodyOf(res));
    return res.blob();
  });
}

/**
 * A POST without a login, for signing in and accepting an invitation (./signin.ts); reads
 * without a login use publicGet. Errors are ApiErrors, as for the other calls.
 */
export async function apiOpen<T>(path: string, body: unknown, schema: Schema<T>): Promise<T> {
  const { res, parsed } = await reach(async () => {
    const res = await fetch(apiUrl(path), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return { res, parsed: await bodyOf(res) };
  });
  if (!res.ok) throw errorFrom(res.status, parsed);
  return schema.parse(parsed);
}

/** The file name in a Content-Disposition header (`attachment; filename="x.zip"`), or `fallback`. */
export function filenameFrom(disposition: string | null, fallback: string): string {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition ?? '');
  const name = match?.[1]?.trim();
  if (!name) return fallback;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/**
 * Fetches a file (an export) and saves it in the browser's downloads, under the name the
 * server gives it. The whole file is read into memory first, as v1 did.
 */
export async function apiDownload(path: string, fallbackName: string): Promise<string> {
  const { res, blob } = await reach(async () => {
    const res = await authorized(path, {});
    if (!res.ok) throw errorFrom(res.status, await bodyOf(res));
    return { res, blob: await res.blob() };
  });
  const name = filenameFrom(res.headers.get('Content-Disposition'), fallbackName);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Give the browser a moment to start the download before the blob goes.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
