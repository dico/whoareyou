// Whether there is a login. On load the layout asks the server (a refresh with the cookie,
// ./auth.ts) and shows nothing until it knows. When the login is gone the layout shows v2's
// sign-in screen instead of the page (lib/domain/SignIn.svelte). Signing in or out, or
// switching household, in another tab is picked up over a BroadcastChannel, without a reload;
// a tab that misses it finds out at its next call, when the session is gone.
import type { QueryClient } from '@tanstack/svelte-query';
import { SignedOutError, endSession, forgetToken, onAuthMessage, renewToken } from './auth.ts';

/** `checking` until the first refresh has answered (watchSession). */
export const session = $state({ signedOut: false, checking: false });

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
 * Finds out whether there is a login (unless `check` is false: the public pages send
 * nothing that says who is looking), then follows the other tabs. Signed out there: forget
 * all data, so nothing private stays on screen. Signed in or switched household there: fetch
 * everything again with a new token. Returns the stop function.
 */
export function watchSession(queryClient: QueryClient, { check = true } = {}): () => void {
  if (check) {
    session.checking = true;
    renewToken()
      .then(
        () => markSignedIn(),
        (err: unknown) => {
          if (err instanceof SignedOutError) markSignedOut();
          // Offline or a server error: show the page, which says what failed.
        }
      )
      .finally(() => {
        session.checking = false;
      });
  }
  return onAuthMessage((message) => {
    forgetToken();
    if (message === 'signed-out') {
      markSignedOut();
      queryClient.clear();
      return;
    }
    renewToken().then(
      () => {
        markSignedIn();
        void queryClient.resetQueries();
      },
      (err: unknown) => {
        if (err instanceof SignedOutError) markSignedOut();
      }
    );
  });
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
