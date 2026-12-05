import { QueryClient } from '@tanstack/svelte-query';

/** One cache for the whole app. Defaults match plan §4.3: show old data while refetching, refetch on focus. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1
    }
  }
});
