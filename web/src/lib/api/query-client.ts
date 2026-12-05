import { QueryClient } from '@tanstack/svelte-query';
import { ApiError } from './client.ts';

/**
 * One cache for the whole app. Defaults match plan §4.3: show old data while
 * refetching, refetch on focus. Retry once for network and server errors;
 * a 4xx answer (not signed in, no access, not found) will not change by retrying.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (failures, error) => failures < 1 && !(error instanceof ApiError && error.status < 500)
    }
  }
});
