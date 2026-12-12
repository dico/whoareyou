// Writes (docs/conventions.md, Frontend): every mutation says which queries it makes stale, so the screen
// that made the change updates at once. Other tabs and devices get the same through
// realtime. Small changes (a checkbox, a status) can show the result before the server
// answers and roll back if it fails.
//
//   export const toggleDone = mutation({
//     fn: (v: { uuid: string; done: boolean }) => apiSend('PATCH', `/reminders/${v.uuid}`, v),
//     invalidates: (v) => [['reminders'], ['contact', v.contactUuid]],
//     optimistic: { key: ['reminders'], update: (list: Reminder[], v) => … }
//   });
//   const save = createMutation(() => toggleDone);
import { mutationOptions, type QueryClient, type QueryKey } from '@tanstack/svelte-query';
import { queryClient as defaultClient } from './query-client.ts';
import { markOwnWrites } from './refetch-batch.ts';

type Optimistic<TVars, TData> = {
  /** The one query whose cached data is changed before the server answers. */
  key: QueryKey;
  /** The data as it will be after the change. Gets undefined if the query is not loaded. */
  update: (data: TData | undefined, vars: TVars) => TData | undefined;
};

/** What onMutate keeps for a rollback; null when nothing was changed. */
type Snapshot = { key: QueryKey; data: unknown } | null;

export type MutationSpec<TVars, TResult, TData> = {
  fn: (vars: TVars) => Promise<TResult>;
  invalidates: (vars: TVars, result: TResult | undefined) => QueryKey[];
  optimistic?: Optimistic<TVars, TData>;
  /** Set when the screen shows the error itself (a form with field errors); otherwise a toast does. */
  silent?: boolean;
};

/** Options for createMutation, with invalidation and optional optimistic update wired in. */
export function mutation<TVars, TResult = void, TData = unknown>(
  spec: MutationSpec<TVars, TResult, TData>,
  client: QueryClient = defaultClient
) {
  const { optimistic } = spec;
  return mutationOptions<TResult, Error, TVars, Snapshot>({
    mutationFn: spec.fn,
    meta: { silent: spec.silent ?? false },
    onMutate: async (vars) => {
      if (!optimistic) return null;
      await client.cancelQueries({ queryKey: optimistic.key });
      const data = client.getQueryData<TData>(optimistic.key);
      client.setQueryData<TData>(optimistic.key, (old) => optimistic.update(old, vars));
      return { key: optimistic.key, data };
    },
    onError: (_error, _vars, snapshot) => {
      if (snapshot) client.setQueryData(snapshot.key, snapshot.data);
    },
    onSettled: async (result, _error, vars) => {
      const keys = spec.invalidates(vars, result);
      // The stream echoes this write back to this tab too: refetched once is enough.
      markOwnWrites(keys);
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
    }
  });
}
