// The only place in web/ that calls fetch (ESLint enforces it). Pages and components
// read through queries in ./queries and write through mutations there.
// Phase 2 adds the bearer token, refresh on 401 and the SSE invalidation.

/** Anything with a zod-style parse, so web/ needs no direct zod import. */
export type Schema<T> = { parse: (data: unknown) => T };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** v1 answers `{ error: "text" }`; v2 services answer `{ error: { code, message } }` (plan §4.2). */
function errorFrom(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object' && 'error' in body) {
    const e = body.error;
    if (typeof e === 'string') return new ApiError(status, e);
    if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string') {
      const code = 'code' in e && typeof e.code === 'string' ? e.code : undefined;
      return new ApiError(status, e.message, code);
    }
  }
  return new ApiError(status, `HTTP ${status}`);
}

export async function apiGet<T>(
  path: string,
  schema: Schema<T>,
  options: { signal?: AbortSignal } = {}
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { Accept: 'application/json' },
    signal: options.signal
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw errorFrom(res.status, body);
  return schema.parse(body);
}
