import { queryOptions } from '@tanstack/svelte-query';
import { ContactDirectory, type DirectoryPerson } from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/** Everyone you can see, with family, following and context (the person list). */
export const directoryQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'directory'] as const,
    queryFn: ({ signal }) => apiGet('/contacts/directory', ContactDirectory, { signal }),
    staleTime: 60_000
  });

/**
 * «Følg» / stop following a person (v1's favourite). Shown at once; family is
 * followed anyway, and members of a followed group stay followed.
 */
export const followPerson = mutation({
  fn: (v: { uuid: string; follow: boolean }) =>
    apiSend('PUT', `/contacts/${v.uuid}`, { is_favorite: v.follow }),
  invalidates: (v) => [['contacts'], ['contact', v.uuid]],
  optimistic: {
    key: directoryQuery().queryKey,
    update: (data: ContactDirectory | undefined, v) =>
      data && {
        ...data,
        people: data.people.map((p): DirectoryPerson =>
          p.uuid === v.uuid
            ? {
                ...p,
                is_favorite: v.follow,
                followed: v.follow || (p.followed && !p.is_favorite)
              }
            : p
        )
      }
  }
});
