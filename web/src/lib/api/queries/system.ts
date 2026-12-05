import { queryOptions } from '@tanstack/svelte-query';
import { HealthResponse } from '#contracts';
import { apiGet } from '../client.ts';

export const healthQuery = () =>
  queryOptions({
    queryKey: ['health'] as const,
    queryFn: ({ signal }) => apiGet('/health', HealthResponse, { signal })
  });
