import { queryOptions } from '@tanstack/svelte-query';
import {
  Done,
  HouseholdInvited,
  HouseholdMembers,
  HouseholdPermissions,
  HouseholdSecurity,
  HouseholdSessions,
  InvitationSent,
  SessionsEnded,
  TrashedContacts,
  TrashedPosts,
  type HouseholdInvite,
  type HouseholdMemberPatch,
  type HouseholdRole,
  type InvitationResend,
  type PermissionChange
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

// The household as its admins see it: name, members, invitations, trusted networks, the
// household's sessions, and the bin. Under ['household'], which realtime refreshes on every
// screen in the household when something changes (household.changed); the bin is under
// ['contacts'] and ['posts'], which their own changes refresh.

const enc = encodeURIComponent;

/** Also the household's name in ['me'] and the switcher. */
export const renameHousehold = mutation({
  fn: (v: { name: string }) => apiSend('PUT', '/auth/tenant', v, Done),
  invalidates: () => [['household'], ['me'], ['account', 'tenants']],
  silent: true
});

export const membersQuery = () =>
  queryOptions({
    queryKey: ['household', 'members'] as const,
    queryFn: ({ signal }) => apiGet('/auth/members', HouseholdMembers, { signal })
  });

/** Errors are shown in the form. A new person is made for them, unless one is linked. */
export const inviteMember = mutation({
  fn: (v: HouseholdInvite) => apiSend('POST', '/auth/invite', v, HouseholdInvited),
  invalidates: () => [['household'], ['contacts']],
  silent: true
});

/** From the member sheet: errors are shown in the form. */
export const saveMember = mutation({
  fn: (v: { uuid: string; patch: HouseholdMemberPatch }) =>
    apiSend('PUT', `/auth/members/${enc(v.uuid)}`, v.patch, Done),
  invalidates: () => [['household'], ['me']],
  silent: true
});

/** From the ⋯ menu (role, login on or off): shown at once, rolled back with a toast on error. */
export const changeMember = mutation({
  fn: (v: { uuid: string; role?: HouseholdRole; is_active?: boolean }) =>
    apiSend('PUT', `/auth/members/${enc(v.uuid)}`, { role: v.role, is_active: v.is_active }, Done),
  invalidates: () => [['household'], ['me']],
  optimistic: {
    key: membersQuery().queryKey,
    update: (data: HouseholdMembers | undefined, v) =>
      data && {
        members: data.members.map((m) =>
          m.uuid === v.uuid
            ? { ...m, role: v.role ?? m.role, is_active: v.is_active ?? m.is_active }
            : m
        )
      }
  }
});

/** Roller og tilgang (admins): what members and limited members may do here. */
export const permissionsQuery = () =>
  queryOptions({
    queryKey: ['household', 'permissions'] as const,
    queryFn: ({ signal }) => apiGet('/auth/permissions', HouseholdPermissions, { signal })
  });

/** One cell of the matrix: shown at once, rolled back with a toast on error. */
export const setPermission = mutation({
  fn: (v: PermissionChange) => apiSend('PUT', '/auth/permissions', v, Done),
  invalidates: () => [['household'], ['me']],
  optimistic: {
    key: permissionsQuery().queryKey,
    update: (data: HouseholdPermissions | undefined, v) =>
      data && {
        roles: { ...data.roles, [v.role]: { ...data.roles[v.role], [v.action]: v.scope } }
      }
  }
});

/** Every role back to the household defaults. */
export const resetPermissions = mutation({
  fn: () => apiSend('DELETE', '/auth/permissions', undefined, Done),
  invalidates: () => [['household'], ['me']]
});

/** Links the member to a person (the suggestion in the list). */
export const linkMember = mutation({
  fn: (v: { uuid: string; contactUuid: string }) =>
    apiSend('PUT', `/auth/members/${enc(v.uuid)}`, { linked_contact_uuid: v.contactUuid }, Done),
  invalidates: () => [['household'], ['me']]
});

/** A new invitation link (the old one stops working). Errors are shown where it was asked. */
export const resendInvitation = mutation({
  fn: (v: { uuid: string } & InvitationResend) =>
    apiSend(
      'POST',
      `/auth/members/${enc(v.uuid)}/invitation`,
      { expires_in_days: v.expires_in_days, language: v.language },
      InvitationSent
    ),
  invalidates: () => [['household']],
  silent: true
});

export const revokeInvitation = mutation({
  fn: (v: { uuid: string }) =>
    apiSend('DELETE', `/auth/members/${enc(v.uuid)}/invitation`, undefined, Done),
  invalidates: () => [['household']]
});

export const securityQuery = () =>
  queryOptions({
    queryKey: ['household', 'security'] as const,
    queryFn: ({ signal }) => apiGet('/auth/tenant/security', HouseholdSecurity, { signal })
  });

/** Errors (an address that is not one) are shown in the form. */
export const saveSecurity = mutation({
  fn: (v: { trusted_ip_ranges: string }) => apiSend('PUT', '/auth/tenant/security', v, Done),
  invalidates: () => [['household', 'security']],
  silent: true
});

export const householdSessionsQuery = () =>
  queryOptions({
    queryKey: ['household', 'sessions'] as const,
    queryFn: ({ signal }) => apiGet('/auth/tenant-sessions', HouseholdSessions, { signal })
  });

/** «Logg ut alle»: everyone in the household and its portal guests, except this device. */
export const endAllHouseholdSessions = mutation({
  fn: () => apiSend('DELETE', '/auth/tenant-sessions', undefined, SessionsEnded),
  invalidates: () => [['household', 'sessions'], ['account', 'sessions'], ['portal-admin']]
});

/** Signs a member out of one device. */
export const endHouseholdSession = mutation({
  fn: (v: { uuid: string }) =>
    apiSend('DELETE', `/auth/tenant-sessions/${enc(v.uuid)}`, undefined, Done),
  invalidates: () => [['household', 'sessions']],
  optimistic: {
    key: householdSessionsQuery().queryKey,
    update: (data: HouseholdSessions | undefined, v) =>
      data && { sessions: data.sessions.filter((s) => s.uuid !== v.uuid) }
  }
});

// ── The bin ──

export const contactBinQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'bin'] as const,
    queryFn: ({ signal }) => apiGet('/contacts/tools/trash', TrashedContacts, { signal })
  });

export const postBinQuery = () =>
  queryOptions({
    queryKey: ['posts', 'bin'] as const,
    queryFn: ({ signal }) => apiGet('/posts/trash', TrashedPosts, { signal })
  });

export const restoreContact = mutation({
  fn: (v: { uuid: string }) => apiSend('POST', `/contacts/tools/restore/${enc(v.uuid)}`, {}, Done),
  invalidates: () => [['contacts'], ['relationships'], ['posts']],
  optimistic: {
    key: contactBinQuery().queryKey,
    update: (data: TrashedContacts | undefined, v) =>
      data && { contacts: data.contacts.filter((c) => c.uuid !== v.uuid) }
  }
});

export const purgeContact = mutation({
  fn: (v: { uuid: string }) =>
    apiSend('DELETE', `/contacts/tools/permanent/${enc(v.uuid)}`, undefined, Done),
  invalidates: () => [['contacts', 'bin']],
  optimistic: {
    key: contactBinQuery().queryKey,
    update: (data: TrashedContacts | undefined, v) =>
      data && { contacts: data.contacts.filter((c) => c.uuid !== v.uuid) }
  }
});

export const emptyContactBin = mutation({
  fn: () => apiSend('DELETE', '/contacts/tools/empty-trash', undefined, Done),
  invalidates: () => [['contacts', 'bin']]
});

export const restorePost = mutation({
  fn: (v: { uuid: string }) => apiSend('POST', `/posts/restore/${enc(v.uuid)}`, {}, Done),
  invalidates: () => [['posts']],
  optimistic: {
    key: postBinQuery().queryKey,
    update: (data: TrashedPosts | undefined, v) =>
      data && { posts: data.posts.filter((p) => p.uuid !== v.uuid) }
  }
});

export const purgePost = mutation({
  fn: (v: { uuid: string }) =>
    apiSend('DELETE', `/posts/permanent/${enc(v.uuid)}`, undefined, Done),
  invalidates: () => [['posts', 'bin']],
  optimistic: {
    key: postBinQuery().queryKey,
    update: (data: TrashedPosts | undefined, v) =>
      data && { posts: data.posts.filter((p) => p.uuid !== v.uuid) }
  }
});

export const emptyPostBin = mutation({
  fn: () => apiSend('DELETE', '/posts/trash', undefined, Done),
  invalidates: () => [['posts', 'bin']]
});
