import { MutationCache, QueryClient } from '@tanstack/svelte-query';
import { ApiError } from './client.ts';

type ErrorReporter = (error: unknown) => void;
let reportError: ErrorReporter = (error) => console.error(error);

/** The layout shows failed writes as a toast; lib/api knows nothing about the UI. */
export function onMutationError(reporter: ErrorReporter): void {
  reportError = reporter;
}

/**
 * One cache for the whole app. Defaults match docs/conventions.md, Frontend: show old data while
 * refetching, refetch on focus. Retry once for network and server errors;
 * a 4xx answer (not signed in, no access, not found) will not change by retrying.
 * A failed write is reported unless the mutation is silent (it shows the error itself).
 */
export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _vars, _context, mutation) => {
      if (mutation.meta?.silent) return;
      // Signed out is shown by the layout, not per failed write.
      if (error instanceof ApiError && error.status === 401) return;
      reportError(error);
    }
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      // (a NetworkError is status 0: no answer, so it is tried again)
      retry: (failures, error) =>
        failures < 1 && !(error instanceof ApiError && error.status > 0 && error.status < 500)
    }
  }
});
