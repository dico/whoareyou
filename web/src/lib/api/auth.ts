// The access token, shared with v1 until the switch (docs/v2-plan.md §6):
// the same localStorage keys, so signing in to one signs in to both.
// v1 does not rotate the refresh token, so both apps may refresh at once.
// Only this file and the other files in lib/api read the token.

const TOKEN_KEY = 'token';
const REFRESH_KEY = 'refreshToken';
/** Renew when less than this is left, like v1 does. */
const RENEW_MARGIN_MS = 60_000;

/** A token is stored (it may still need renewing). */
export function hasLogin(): boolean {
  return Boolean(localStorage.getItem(TOKEN_KEY) || localStorage.getItem(REFRESH_KEY));
}

/** No valid login: the refresh token is missing or the server rejected it. */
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

let renewing: Promise<string> | null = null;

/**
 * Exchange the refresh token for a new access token. Concurrent callers share
 * one request. Throws SignedOutError when the session is gone (and clears the
 * tokens, as v1 does); network errors are thrown as they are.
 */
export function renewToken(): Promise<string> {
  renewing ??= (async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) throw new SignedOutError();
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken })
    });
    if (res.status === 400 || res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_KEY);
      throw new SignedOutError();
    }
    if (!res.ok) throw new Error(`Could not renew the login (HTTP ${res.status})`);
    const { token } = (await res.json()) as { token: string };
    localStorage.setItem(TOKEN_KEY, token);
    return token;
  })().finally(() => {
    renewing = null;
  });
  return renewing;
}

/** A token that is valid for at least another minute, renewing it if needed. */
export async function freshToken(): Promise<string> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token && msUntilExpiry(token) > RENEW_MARGIN_MS) return token;
  if (!token && !localStorage.getItem(REFRESH_KEY)) throw new SignedOutError();
  return renewToken();
}

/** After signing in (v2's sign-in screen, an invitation): both tokens, for v1 and v2 alike. */
export function storeLogin(token: string, refreshToken: string): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(REFRESH_KEY, refreshToken);
}

/** After switching household: the new access token, for v1 and v2 alike. */
export function setAccessToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

/**
 * Ends this session on the server and forgets the login here, as v1's «Logg ut» does (v1 in
 * this browser is signed out too).
 */
export async function endSession(): Promise<void> {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken })
    });
  } catch {
    // Offline: the login is forgotten here all the same.
  }
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}
