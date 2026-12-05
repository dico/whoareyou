import { queryOptions } from '@tanstack/svelte-query';
import { Me } from '#contracts';
import { apiGet } from '../client.ts';

/** The signed-in user in the active tenant. */
export const meQuery = () =>
  queryOptions({
    queryKey: ['me'] as const,
    queryFn: ({ signal }) => apiGet('/auth/me', Me, { signal }),
    staleTime: 5 * 60_000
  });
