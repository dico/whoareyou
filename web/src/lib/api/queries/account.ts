import { queryOptions } from '@tanstack/svelte-query';
import {
  AccountSessions,
  ApiTokenActivity,
  ApiTokenCreated,
  ApiTokens,
  LoginHistory,
  MyTenants,
  Passkeys,
  ProfileSaved,
  SensitiveModeSaved,
  SwitchTenantResult,
  TwoFactorEnabled,
  TwoFactorSetup,
  TwoFactorStatus,
  type ApiTokenInput,
  type Language,
  type PasswordChange,
  type ProfilePatch
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

// The signed-in user's own account. Everything here is under ['account'] (or ['me']), which
// realtime refreshes on the user's other screens when something changes (account.changed).

/** Name and e-mail. Errors are shown in the form. */
export const saveProfile = mutation({
  fn: (v: ProfilePatch) => apiSend('PUT', '/auth/profile', v, ProfileSaved),
  invalidates: () => [['me']],
  silent: true
});

/** The app's language for this user, on every device. */
export const saveLanguage = mutation({
  fn: (v: { language: Language }) => apiSend('PATCH', '/auth/language', v),
  invalidates: () => [['me']]
});

/**
 * Sensitive people and posts on this device. Everything is fetched again, since what may be
 * shown changes everywhere.
 */
export const setSensitiveMode = mutation({
  fn: (v: { enabled: boolean; durationMinutes?: number }) =>
    apiSend('POST', '/auth/sensitive-mode', v, SensitiveModeSaved),
  invalidates: () => [[]]
});

/** The households the user belongs to. */
export const tenantsQuery = () =>
  queryOptions({
    queryKey: ['account', 'tenants'] as const,
    queryFn: ({ signal }) => apiGet('/auth/my-tenants', MyTenants, { signal })
  });

/** A new access token for the other household; the caller stores it and starts over. */
export const switchTenant = mutation({
  fn: (v: { tenantUuid: string }) =>
    apiSend('POST', '/auth/switch-tenant', { tenant_uuid: v.tenantUuid }, SwitchTenantResult),
  invalidates: () => []
});

/** Signs out every other session too. Errors are shown in the form. */
export const changePassword = mutation({
  fn: (v: PasswordChange) => apiSend('POST', '/auth/change-password', v),
  invalidates: () => [['account', 'sessions']],
  silent: true
});

export const sessionsQuery = () =>
  queryOptions({
    queryKey: ['account', 'sessions'] as const,
    queryFn: ({ signal }) => apiGet('/auth/sessions', AccountSessions, { signal })
  });

/** Signs out one other device. */
export const revokeSession = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/auth/sessions/${encodeURIComponent(v.uuid)}`),
  invalidates: () => [['account', 'sessions']],
  optimistic: {
    key: sessionsQuery().queryKey,
    update: (data: AccountSessions | undefined, v) =>
      data && { sessions: data.sessions.filter((s) => s.uuid !== v.uuid) }
  }
});

/** Signs out every device but this one. */
export const revokeOtherSessions = mutation({
  fn: () => apiSend('DELETE', '/auth/sessions'),
  invalidates: () => [['account', 'sessions']]
});

/** The user's own recent sign-ins and failed attempts, newest first. */
export const loginHistoryQuery = () =>
  queryOptions({
    queryKey: ['account', 'login-history'] as const,
    queryFn: ({ signal }) => apiGet('/auth/login-history', LoginHistory, { signal })
  });

export const twoFactorQuery = () =>
  queryOptions({
    queryKey: ['account', 'two-factor'] as const,
    queryFn: ({ signal }) => apiGet('/auth/2fa/status', TwoFactorStatus, { signal })
  });

/** A new secret for the authenticator app (not on until a code is confirmed). */
export const setupTwoFactor = mutation({
  fn: () => apiSend('POST', '/auth/2fa/setup', {}, TwoFactorSetup),
  invalidates: () => [],
  silent: true
});

/** Turns two-factor on with a code from the app, and gets the backup codes (shown once). */
export const enableTwoFactor = mutation({
  fn: (v: { code: string }) => apiSend('POST', '/auth/2fa/enable', v, TwoFactorEnabled),
  invalidates: () => [['account', 'two-factor']],
  silent: true
});

/** Needs the password. */
export const disableTwoFactor = mutation({
  fn: (v: { password: string }) => apiSend('POST', '/auth/2fa/disable', v),
  invalidates: () => [['account', 'two-factor']],
  silent: true
});

export const passkeysQuery = () =>
  queryOptions({
    queryKey: ['account', 'passkeys'] as const,
    queryFn: ({ signal }) => apiGet('/auth/passkeys', Passkeys, { signal })
  });

export const removePasskey = mutation({
  fn: (v: { id: number }) => apiSend('DELETE', `/auth/passkeys/${v.id}`),
  invalidates: () => [['account', 'passkeys']],
  optimistic: {
    key: passkeysQuery().queryKey,
    update: (data: Passkeys | undefined, v) =>
      data && { passkeys: data.passkeys.filter((p) => p.id !== v.id) }
  }
});

/** The user's API tokens for AI agents (admins only). */
export const apiTokensQuery = () =>
  queryOptions({
    queryKey: ['account', 'api-tokens'] as const,
    queryFn: ({ signal }) => apiGet('/api-tokens', ApiTokens, { signal })
  });

/** A new token; the answer has the token itself, shown once. Errors are shown in the form. */
export const createApiToken = mutation({
  fn: (v: ApiTokenInput) => apiSend('POST', '/api-tokens', v, ApiTokenCreated),
  invalidates: () => [['account', 'api-tokens']],
  silent: true
});

/** The token stops working at once. */
export const revokeApiToken = mutation({
  fn: (v: { uuid: string }) =>
    apiSend('POST', `/api-tokens/${encodeURIComponent(v.uuid)}/revoke`, {}),
  invalidates: () => [['account', 'api-tokens']],
  optimistic: {
    key: apiTokensQuery().queryKey,
    update: (data: ApiTokens | undefined, v) =>
      data && {
        ...data,
        tokens: data.tokens.map((token) =>
          token.uuid === v.uuid ? { ...token, status: 'revoked' as const } : token
        )
      }
  }
});

/** What a token did, newest first. */
export const apiTokenActivityQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['account', 'api-tokens', uuid, 'activity'] as const,
    queryFn: ({ signal }) =>
      apiGet(`/api-tokens/${encodeURIComponent(uuid)}/activity`, ApiTokenActivity, { signal })
  });
