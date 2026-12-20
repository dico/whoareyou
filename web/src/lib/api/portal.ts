// The family portal's own client (routes/portal, docs/portal.md). A guest is not a member:
// their login is a cookie of its own (way_portal, Path=/api/portal/auth) and a portal access
// token that the main app's client (./client.ts, ./auth.ts) never sees, and this one never
// sends the main app's. As there, the access token (15 minutes) is kept in memory only,
// fetched with the cookie when a page loads and again on a 401, one request at a time.
// Pictures need nothing: the server sets way_portal_media for /uploads with every token.
//
// The portal's refresh does not swap the cookie, so tabs need no lock between them.
import {
  PortalSignedIn,
  type PortalLoginInput,
  type PortalSelf,
  type PortalShareLinkInput
} from '#contracts';
import { msUntilExpiry } from './auth.ts';
import {
  ApiError,
  apiOpen,
  apiUrl,
  bodyOf,
  errorFrom,
  reach,
  type Method,
  type Schema
} from './client.ts';

/** Renew when less than this is left. */
const RENEW_MARGIN_MS = 60_000;
/** The header the server asks for on refresh and logout (backend/src/http/refresh-cookie.ts). */
const CSRF = { 'X-Requested-With': 'fetch' } as const;

let accessToken: string | null = null;
let renewing: Promise<string> | null = null;
let signedOut: () => void = () => {};

/** No portal login: no cookie, the session ended, or the portal is off for the household. */
export class PortalSignedOutError extends Error {
  constructor() {
    super('Not signed in to the portal');
    this.name = 'PortalSignedOutError';
  }
}

/** Called when a call finds the login gone (the layout goes to the sign-in). Returns the stop. */
export function onPortalSignedOut(listener: () => void): () => void {
  signedOut = listener;
  return () => {
    if (signedOut === listener) signedOut = () => {};
  };
}

/**
 * A new access token from the cookie. Concurrent callers share one request. Throws
 * PortalSignedOutError when there is no login (a 403 is a portal turned off, a 404 one off
 * in code: signed out all the same); network errors are thrown as they are.
 */
function renewToken(): Promise<string> {
  renewing ??= reach(async () => {
    const res = await fetch(apiUrl('/portal/auth/refresh'), {
      method: 'POST',
      headers: { Accept: 'application/json', ...CSRF }
    });
    const body = await bodyOf(res);
    if ([400, 401, 403, 404].includes(res.status)) {
      accessToken = null;
      throw new PortalSignedOutError();
    }
    if (!res.ok) throw errorFrom(res.status, body);
    accessToken = PortalSignedIn.parse(body).token;
    return accessToken;
  }).finally(() => {
    renewing = null;
  });
  return renewing;
}

async function freshToken(): Promise<string> {
  if (accessToken && msUntilExpiry(accessToken) > RENEW_MARGIN_MS) return accessToken;
  return renewToken();
}

type Init = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

async function authorized(path: string, init: Init): Promise<Response> {
  const url = apiUrl(`/portal${path}`);
  const send = (token: string) =>
    fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  try {
    const first = await send(await freshToken());
    const res = first.status === 401 ? await send(await renewToken()) : first;
    if (res.status === 401) signedOut();
    return res;
  } catch (err) {
    if (err instanceof PortalSignedOutError) {
      signedOut();
      throw new ApiError(401, err.message, { code: 'unauthorized' });
    }
    throw err;
  }
}

/** Read under /api/portal; the schema checks the answer against the contract. */
export async function portalGet<T>(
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

/** Write under /api/portal. A plain object goes as JSON, FormData as it is (photos). */
export async function portalSend(method: Method, path: string, body?: unknown): Promise<void>;
export async function portalSend<T>(
  method: Method,
  path: string,
  body: unknown,
  schema: Schema<T>
): Promise<T>;
export async function portalSend<T>(
  method: Method,
  path: string,
  body?: unknown,
  schema?: Schema<T>
): Promise<T | undefined> {
  const isForm = body instanceof FormData;
  const { res, parsed } = await reach(async () => {
    const res = await authorized(path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined || isForm ? {} : { 'Content-Type': 'application/json' })
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body)
    });
    return { res, parsed: await bodyOf(res) };
  });
  if (!res.ok) throw errorFrom(res.status, parsed);
  return schema ? schema.parse(parsed) : undefined;
}

/** Signs in with e-mail and password; the cookies come with the answer. */
export async function portalLogIn(input: PortalLoginInput): Promise<PortalSelf> {
  const signed = await apiOpen(
    '/portal/auth/login',
    { email: input.email.trim(), password: input.password },
    PortalSignedIn
  );
  accessToken = signed.token;
  return signed.guest;
}

/** Signs in with the token from a share link (/portal/s#<token>). */
export async function portalOpenLink(input: PortalShareLinkInput): Promise<PortalSelf> {
  const signed = await apiOpen('/portal/auth/link', input, PortalSignedIn);
  accessToken = signed.token;
  return signed.guest;
}

/**
 * Whether this browser has a portal login (the cookie), renewing the token if so. Network
 * and server errors are thrown.
 */
export async function hasPortalLogin(): Promise<boolean> {
  try {
    await renewToken();
    return true;
  } catch (err) {
    if (err instanceof PortalSignedOutError) return false;
    throw err;
  }
}

/** Ends the session on the server (which clears the cookies) and forgets the token here. */
export async function portalSignOut(): Promise<void> {
  accessToken = null;
  try {
    await fetch(apiUrl('/portal/auth/logout'), {
      method: 'POST',
      headers: { Accept: 'application/json', ...CSRF }
    });
  } catch {
    // Offline: forgotten here all the same; the session ends when an admin or time ends it.
  }
}
