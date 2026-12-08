// Whether there is a login, shared with v1 through localStorage (./auth.ts).
// When the login is gone the layout shows v2's sign-in screen instead of the page
// (lib/domain/SignIn.svelte). Signing in or out in another tab, also in v1, is
// picked up through the storage event, without a reload.
import type { QueryClient } from '@tanstack/svelte-query';
import { endSession, hasLogin } from './auth.ts';

/** Set from localStorage by watchSession, which the layout calls before the first render. */
export const session = $state({ signedOut: false });

let waiting: (() => void)[] = [];

/** Called where a SignedOutError from ./auth.ts is caught (client.ts, realtime.svelte.ts). */
export function markSignedOut(): void {
  session.signedOut = true;
}

/** Resolves when there is a login again (right away if there is one). */
export function whenSignedIn(): Promise<void> {
  if (!session.signedOut) return Promise.resolve();
  return new Promise((resolve) => waiting.push(resolve));
}

function markSignedIn(): void {
  session.signedOut = false;
  for (const resolve of waiting) resolve();
  waiting = [];
}

/**
 * Reads whether there is a login, then follows logins in other tabs. Signed out there:
 * forget all data, so nothing private stays on screen. Signed in there: fetch everything
 * again. Returns the stop function.
 */
export function watchSession(queryClient: QueryClient): () => void {
  session.signedOut = !hasLogin();
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== 'token' && event.key !== 'refreshToken') return;
    const loggedIn = hasLogin();
    if (loggedIn && session.signedOut) {
      markSignedIn();
      void queryClient.resetQueries();
    } else if (!loggedIn && !session.signedOut) {
      markSignedOut();
      queryClient.clear();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** Signed in in this tab (the sign-in screen, an invitation): show the page and fetch it all. */
export function signedInHere(queryClient: QueryClient): void {
  markSignedIn();
  void queryClient.resetQueries();
}

/** «Logg ut» in v2: ends the session, forgets all data and shows the sign-in screen. */
export async function signOut(queryClient: QueryClient): Promise<void> {
  await endSession();
  markSignedOut();
  queryClient.clear();
}
