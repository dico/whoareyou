import { queryOptions } from '@tanstack/svelte-query';
import { GlobalSearchResponse } from '#contracts';
import { apiGet } from '../client.ts';

/** People, groups and posts matching the text (v1's search, at least two characters). */
export const globalSearchQuery = (q: string) =>
  queryOptions({
    queryKey: ['search', q] as const,
    queryFn: ({ signal }) =>
      apiGet(`/contacts/search/global?q=${encodeURIComponent(q)}`, GlobalSearchResponse, {
        signal
      }),
    staleTime: 30_000
  });
