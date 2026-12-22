import { queryOptions } from '@tanstack/svelte-query';
import {
  SignageFeed,
  SignageScreenSaved,
  SignageScreens,
  SignageToken,
  type SignageInput
} from '#contracts';
import { apiGet, apiSend, publicGet } from '../client.ts';
import { mutation } from '../mutations.ts';

// Infoskjerm, through v1's routes (backend/src/routes/signage.js). The screens are under
// ['signage'], which a write in v1 or on another device refreshes (v1.changed). What a
// screen shows is read by its secret token, without a login.

const at = (uuid: string) => `/signage/${encodeURIComponent(uuid)}`;

/** The family's screens, newest first (admins only: the server refuses others). */
export const signageScreensQuery = () =>
  queryOptions({
    queryKey: ['signage'] as const,
    queryFn: ({ signal }) => apiGet('/signage', SignageScreens, { signal })
  });

/** A new screen (the answer has its link) or the whole form for one. */
export const saveScreen = mutation({
  fn: (v: { uuid?: string; values: SignageInput }) =>
    v.uuid
      ? apiSend('PATCH', at(v.uuid), v.values, SignageScreenSaved)
      : apiSend('POST', '/signage', v.values, SignageScreenSaved),
  invalidates: () => [['signage']],
  silent: true
});

/** Turn a screen off (its link stops working) or on again. */
export const setScreenActive = mutation({
  fn: (v: { uuid: string; active: boolean }) =>
    apiSend('PATCH', at(v.uuid), { is_active: v.active }, SignageScreenSaved),
  invalidates: () => [['signage']],
  optimistic: {
    key: ['signage'],
    update: (data: SignageScreens | undefined, v) =>
      data && {
        ...data,
        screens: data.screens.map((s) => (s.uuid === v.uuid ? { ...s, is_active: v.active } : s))
      }
  }
});

/** A new secret link; the old one stops working. */
export const newScreenLink = mutation({
  fn: (v: { uuid: string }) => apiSend('POST', `${at(v.uuid)}/regenerate-token`, {}, SignageToken),
  invalidates: () => [['signage']]
});

export const deleteScreen = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', at(v.uuid)),
  invalidates: () => [['signage']]
});

/** What a screen shows, by its token. */
export function loadSignageFeed(token: string, signal?: AbortSignal): Promise<SignageFeed> {
  return publicGet(`/signage/feed/${encodeURIComponent(token)}`, SignageFeed, { signal });
}

/** A picture on the screen: an <img> sends no login, so it goes through the token's route. */
export function signageImageUrl(token: string, filePath: string): string {
  const path = filePath.replace(/^\/uploads\//, '');
  return `/api/signage/media/${encodeURIComponent(token)}?path=${encodeURIComponent(path)}`;
}
