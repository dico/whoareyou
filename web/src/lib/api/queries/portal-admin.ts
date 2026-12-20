import { queryOptions } from '@tanstack/svelte-query';
import {
  Done,
  PortalAdminGuestCreated,
  PortalAdminGuests,
  PortalAdminLinkCreated,
  PortalAdminLinks,
  PortalAdminSessions,
  PortalAdminSettings,
  type PortalAdminGuestInput,
  type PortalAdminGuestPatch,
  type PortalAdminLinkInput
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

// The family portal as the household's admins run it (/api/portal-admin, docs/portal.md
// «Admin»). Under ['portal-admin'], which a write on another device refreshes (v1.changed);
// the household's switch is under ['household', 'portal'], which household.changed refreshes.

const enc = encodeURIComponent;

export const portalSettingsQuery = () =>
  queryOptions({
    queryKey: ['household', 'portal'] as const,
    queryFn: ({ signal }) => apiGet('/portal-admin/settings', PortalAdminSettings, { signal })
  });

/** Guests get in, or not, for the whole household. */
export const setPortalEnabled = mutation({
  fn: (v: { enabled: boolean }) =>
    apiSend('PUT', '/auth/tenant/security', { portal_enabled: v.enabled }, Done),
  invalidates: () => [['household', 'portal']],
  optimistic: {
    key: portalSettingsQuery().queryKey,
    update: (data: PortalAdminSettings | undefined, v) => data && { ...data, enabled: v.enabled }
  }
});

export const portalGuestsQuery = () =>
  queryOptions({
    queryKey: ['portal-admin', 'guests'] as const,
    queryFn: ({ signal }) => apiGet('/portal-admin/guests', PortalAdminGuests, { signal })
  });

/** A new guest, or what changed for one. Errors are shown in the sheet. */
export const saveGuest = mutation({
  fn: (v: { uuid?: string; values: PortalAdminGuestInput | PortalAdminGuestPatch }) =>
    v.uuid
      ? apiSend('PUT', `/portal-admin/guests/${enc(v.uuid)}`, v.values, Done).then(() => ({
          uuid: v.uuid as string
        }))
      : apiSend('POST', '/portal-admin/guests', v.values, PortalAdminGuestCreated),
  invalidates: () => [['portal-admin']],
  silent: true
});

/** Active or not (deactivating signs out every device), and the digest e-mail. */
export const setGuestFlags = mutation({
  fn: (v: { uuid: string; is_active?: boolean; notifications_enabled?: boolean }) =>
    apiSend(
      'PUT',
      `/portal-admin/guests/${enc(v.uuid)}`,
      { is_active: v.is_active, notifications_enabled: v.notifications_enabled },
      Done
    ),
  invalidates: () => [['portal-admin']],
  optimistic: {
    key: portalGuestsQuery().queryKey,
    update: (data: PortalAdminGuests | undefined, v) =>
      data && {
        guests: data.guests.map((g) =>
          g.uuid === v.uuid
            ? {
                ...g,
                is_active: v.is_active ?? g.is_active,
                notifications_enabled: v.notifications_enabled ?? g.notifications_enabled
              }
            : g
        )
      }
  }
});

export const deleteGuest = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/portal-admin/guests/${enc(v.uuid)}`),
  invalidates: () => [['portal-admin']]
});

export const portalLinksQuery = () =>
  queryOptions({
    queryKey: ['portal-admin', 'links'] as const,
    queryFn: ({ signal }) => apiGet('/portal-admin/links', PortalAdminLinks, { signal })
  });

/** A new link: the answer's url (token after #) is shown once. Errors are shown in the sheet. */
export const createLink = mutation({
  fn: (v: PortalAdminLinkInput) =>
    apiSend('POST', '/portal-admin/links', v, PortalAdminLinkCreated),
  invalidates: () => [['portal-admin']],
  silent: true
});

/** The link stops working (a link for people also deactivates the guest it made). */
export const revokeLink = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/portal-admin/links/${enc(v.uuid)}`),
  invalidates: () => [['portal-admin']],
  optimistic: {
    key: portalLinksQuery().queryKey,
    update: (data: PortalAdminLinks | undefined, v) =>
      data && { links: data.links.filter((l) => l.uuid !== v.uuid) }
  }
});

export const portalSessionsQuery = () =>
  queryOptions({
    queryKey: ['portal-admin', 'sessions'] as const,
    queryFn: ({ signal }) => apiGet('/portal-admin/sessions', PortalAdminSessions, { signal })
  });

/** Signs a guest out of one device. */
export const endPortalSession = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/portal-admin/sessions/${enc(v.uuid)}`),
  invalidates: () => [['portal-admin']],
  optimistic: {
    key: portalSessionsQuery().queryKey,
    update: (data: PortalAdminSessions | undefined, v) =>
      data && { sessions: data.sessions.filter((s) => s.uuid !== v.uuid) }
  }
});
