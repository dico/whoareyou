// The login. The refresh token is in an httpOnly cookie that script cannot read (the server
// sets it when someone signs in, docs/security.md «Session cookie»); the access token is kept
// here, in memory only, and fetched with the cookie on every page load. Nothing about the
// login is in localStorage or sessionStorage. Only this file and the other files in lib/api
// read the token.
//
// Tabs share the cookie, not the access token: each tab renews its own. Signing in or out,
// or switching household, is told to the other tabs over a BroadcastChannel
// (./session.svelte.ts listens).

/** Renew when less than this is left. */
const RENEW_MARGIN_MS = 60_000;
/** The header the server asks for on refresh and logout (backend/src/http/refresh-cookie.ts). */
const CSRF = { 'X-Requested-With': 'fetch' } as const;
/** The keys v1 and v2 kept the tokens under before the cookie. */
const OLD_KEYS = ['token', 'refreshToken'] as const;

let accessToken: string | null = null;

/** No valid login: there is no cookie, or the server rejected it. */
export class SignedOutError extends Error {
  constructor() {
    super('Not signed in');
    this.name = 'SignedOutError';
  }
}

/** Milliseconds until the JWT expires; 0 if it cannot be read. Exported for tests. */
export function msUntilExpiry(token: string, now = Date.now()): number {
  try {
    const part = token.split('.')[1] ?? '';
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const payload: unknown = JSON.parse(json);
    const exp = payload && typeof payload === 'object' && 'exp' in payload ? payload.exp : null;
    return typeof exp === 'number' ? exp * 1000 - now : 0;
  } catch {
    return 0;
  }
}

/** The access token as it is now, without renewing (an <img> address, ./media.ts). */
export function currentToken(): string | null {
  return accessToken;
}

/**
 * The refresh token kept in localStorage before the cookie, taken out of storage so it is
 * sent once (to move the session into the cookie) and never kept again. The old access token
 * is dropped.
 */
function takeOldRefreshToken(): string | null {
  try {
    const old = localStorage.getItem('refreshToken');
    for (const key of OLD_KEYS) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
    return old;
  } catch {
    return null;
  }
}

/** One refresh at a time across the tabs, so they swap the cookie in turn. */
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? locks.request('way-refresh', work) : work();
}

let renewing: Promise<string> | null = null;

/**
 * A new access token for the cookie's session. Concurrent callers share one request. Throws
 * SignedOutError when there is no session (and forgets the token); network errors are
 * thrown as they are.
 */
export function renewToken(): Promise<string> {
  renewing ??= oneAtATime(async () => {
    const old = takeOldRefreshToken();
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { Accept: 'application/json', ...CSRF, 'Content-Type': 'application/json' },
      body: JSON.stringify(old ? { refreshToken: old } : {})
    });
    if (res.status === 400 || res.status === 401) {
      accessToken = null;
      throw new SignedOutError();
    }
    if (!res.ok) throw new Error(`Could not renew the login (HTTP ${res.status})`);
    const { token } = (await res.json()) as { token: string };
    accessToken = token;
    return token;
  }).finally(() => {
    renewing = null;
  });
  return renewing;
}

/** A token that is valid for at least another minute, renewing it if needed. */
export async function freshToken(): Promise<string> {
  if (accessToken && msUntilExpiry(accessToken) > RENEW_MARGIN_MS) return accessToken;
  return renewToken();
}

/** What tabs tell each other (./session.svelte.ts). */
export type AuthMessage = 'signed-in' | 'signed-out' | 'switched';

const CHANNEL = 'way-auth';
let channel: BroadcastChannel | null = null;

function openChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  channel ??= new BroadcastChannel(CHANNEL);
  return channel;
}

/** Calls `listener` with what other tabs say. Returns the stop function. */
export function onAuthMessage(listener: (message: AuthMessage) => void): () => void {
  const ch = openChannel();
  if (!ch) return () => {};
  const onMessage = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (data === 'signed-in' || data === 'signed-out' || data === 'switched') listener(data);
  };
  ch.addEventListener('message', onMessage);
  return () => ch.removeEventListener('message', onMessage);
}

function tell(message: AuthMessage): void {
  openChannel()?.postMessage(message);
}

/** A message from another tab: forget this tab's access token (the next call renews it). */
export function forgetToken(): void {
  accessToken = null;
}

/** After signing in (v2's sign-in screen, an invitation). The cookie came with the answer. */
export function storeLogin(token: string): void {
  accessToken = token;
  tell('signed-in');
}

/** After switching household: the new access token (the session remembers the household). */
export function setAccessToken(token: string): void {
  accessToken = token;
  tell('switched');
}

/** Ends this session on the server (which clears the cookie) and forgets the login here. */
export async function endSession(): Promise<void> {
  const token = accessToken;
  accessToken = null;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        ...CSRF,
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
  } catch {
    // Offline: the login is forgotten here all the same, and the session ends on its own.
  }
  tell('signed-out');
}
