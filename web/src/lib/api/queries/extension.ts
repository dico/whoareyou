import { queryOptions } from '@tanstack/svelte-query';
import { EXTENSION_ZIP_PATH, ExtensionInfo } from '#contracts';
import { publicGet } from '../client.ts';

// The Chrome extension on offer (backend/src/http/routes/extension.ts): its version, made
// from extension/ with the deployed app, and the zip to download. No login needed.

/** Where the zip is downloaded from (a plain link: the server sends it as a file). */
export const EXTENSION_DOWNLOAD = EXTENSION_ZIP_PATH;

export const extensionInfoQuery = () =>
  queryOptions({
    queryKey: ['extension'] as const,
    queryFn: ({ signal }) => publicGet('/extension', ExtensionInfo, { signal }),
    staleTime: 60 * 60 * 1000
  });
