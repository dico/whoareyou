// The only place in web/ that calls the API (ESLint keeps fetch inside lib/api).
// Pages and components read through queries in ./queries and write through
// mutations there. Every call carries the shared login (./auth.ts) and is
// retried once with a renewed token on 401.
import { ApiErrorBody, type ErrorCode } from '#contracts';
import { SignedOutError, freshToken, renewToken } from './auth.ts';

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

/** Error bodies are { error: message, code?, fields? } (shared/contracts/src/errors.ts). */
export function errorFrom(status: number, body: unknown): ApiError {
  const parsed = ApiErrorBody.safeParse(body);
  if (!parsed.success) return new ApiError(status, `HTTP ${status}`);
  const { error, ...extra } = parsed.data;
  return new ApiError(status, error, extra);
}

type Init = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

async function authorized(path: string, init: Init): Promise<Response> {
  const send = (token: string) =>
    fetch(`/api${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` }
    });
  try {
    const res = await send(await freshToken());
    return res.status === 401 ? await send(await renewToken()) : res;
  } catch (err) {
    if (err instanceof SignedOutError)
      throw new ApiError(401, err.message, { code: 'unauthorized' });
    throw err;
  }
}

export async function apiGet<T>(
  path: string,
  schema: Schema<T>,
  options: { signal?: AbortSignal } = {}
): Promise<T> {
  const res = await authorized(path, {
    headers: { Accept: 'application/json' },
    signal: options.signal
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw errorFrom(res.status, body);
  return schema.parse(body);
}
