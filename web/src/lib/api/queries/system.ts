import { infiniteQueryOptions, queryOptions } from '@tanstack/svelte-query';
import {
  AccessSettings,
  AuditLog,
  Done,
  GeoTestResult,
  MailSaved,
  MailSettings,
  MailTestResult,
  PulseSettings,
  PulseTestResult,
  SessionsEnded,
  SystemHouseholdCreated,
  SystemHouseholdMembers,
  SystemHouseholds,
  SystemPasswordResetDone,
  SystemSettings,
  type AccessSettingsPatch,
  type AuditKind,
  type GeoTestInput,
  type MailSettingsInput,
  type PulseSettingsInput,
  type SystemHouseholdCreate,
  type SystemSettingsPatch
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

// System administration (system admins only; the server says no to others): every
// household, the sign-in options, e-mail and who may reach the app. Under ['system'];
// nothing else shows it, so it has no realtime event. A new or deleted household also
// changes the household switcher (['account', 'tenants']).

const enc = encodeURIComponent;

export const systemHouseholdsQuery = () =>
  queryOptions({
    queryKey: ['system', 'households'] as const,
    queryFn: ({ signal }) => apiGet('/auth/tenants', SystemHouseholds, { signal })
  });

/** The accounts whose home a household is (for «Nytt passord»). */
export const systemAccountsQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['system', 'households', uuid, 'accounts'] as const,
    queryFn: ({ signal }) =>
      apiGet(`/system/tenants/${enc(uuid)}/members`, SystemHouseholdMembers, { signal })
  });

/** Errors are shown in the sheet. */
export const createSystemHousehold = mutation({
  fn: (v: SystemHouseholdCreate) => apiSend('POST', '/system/tenants', v, SystemHouseholdCreated),
  invalidates: () => [['system', 'households']],
  silent: true
});

export const resetSystemPassword = mutation({
  fn: (v: { uuid: string; user_uuid: string; new_password: string }) =>
    apiSend(
      'POST',
      `/system/tenants/${enc(v.uuid)}/reset-password`,
      { user_uuid: v.user_uuid, new_password: v.new_password },
      SystemPasswordResetDone
    ),
  invalidates: () => [],
  silent: true
});

export const deleteSystemHousehold = mutation({
  fn: (v: { uuid: string; admin_password: string }) =>
    apiSend(
      'POST',
      `/system/tenants/${enc(v.uuid)}/delete`,
      { admin_password: v.admin_password },
      Done
    ),
  invalidates: () => [
    ['system', 'households'],
    ['account', 'tenants']
  ],
  silent: true
});

/** «Logg ut alle» in the installation: every session and portal guest, except this device. */
export const endAllSessions = mutation({
  fn: () => apiSend('DELETE', '/system/sessions', undefined, SessionsEnded),
  invalidates: () => [
    ['account', 'sessions'],
    ['household', 'sessions'],
    ['portal-admin']
  ]
});

export const systemSettingsQuery = () =>
  queryOptions({
    queryKey: ['system', 'settings'] as const,
    queryFn: ({ signal }) => apiGet('/system/settings', SystemSettings, { signal })
  });

/** One switch: shown at once, rolled back with a toast on error. */
export const saveSystemSettings = mutation({
  fn: (v: SystemSettingsPatch) => apiSend('PUT', '/system/settings', v, Done),
  invalidates: () => [['system', 'settings'], ['sign-in-options']],
  optimistic: {
    key: systemSettingsQuery().queryKey,
    update: (data: SystemSettings | undefined, v) => data && { ...data, ...v }
  }
});

export const mailSettingsQuery = () =>
  queryOptions({
    queryKey: ['system', 'mail'] as const,
    queryFn: ({ signal }) => apiGet('/system/smtp', MailSettings, { signal })
  });

/** The form and «Fjern oppsettet» (host ''): errors are shown on the page. */
export const saveMailSettings = mutation({
  fn: (v: MailSettingsInput) => apiSend('PUT', '/system/smtp', v, MailSaved),
  invalidates: () => [['system', 'mail']],
  silent: true
});

/** «E-post ved ny innlogging» alone: shown at once, rolled back with a toast on error. */
export const setLoginNotify = mutation({
  fn: (v: { login_notify: boolean }) => apiSend('PUT', '/system/smtp', v, MailSaved),
  invalidates: () => [['system', 'mail']],
  optimistic: {
    key: mailSettingsQuery().queryKey,
    update: (data: MailSettings | undefined, v) => data && { ...data, ...v }
  }
});

/** Always answers; `ok` says whether the test e-mail went. */
export const testMail = mutation({
  fn: () => apiSend('POST', '/system/smtp/test', {}, MailTestResult),
  invalidates: () => [],
  silent: true
});

export const accessSettingsQuery = () =>
  queryOptions({
    queryKey: ['system', 'access'] as const,
    queryFn: ({ signal }) => apiGet('/system/ip-security', AccessSettings, { signal })
  });

/** Refused (409, with the field) when it would shut out this browser's address. */
export const saveAccessSettings = mutation({
  fn: (v: AccessSettingsPatch) => apiSend('PUT', '/system/ip-security', v, Done),
  invalidates: () => [['system', 'access']],
  silent: true
});

export const testGeo = mutation({
  fn: (v: GeoTestInput) => apiSend('POST', '/system/ip-security/test', v, GeoTestResult),
  invalidates: () => [],
  silent: true
});

/** What the app reports to Pulse, and its checks as they are now. */
export const pulseSettingsQuery = () =>
  queryOptions({
    queryKey: ['system', 'pulse'] as const,
    queryFn: ({ signal }) => apiGet('/system/pulse', PulseSettings, { signal })
  });

/** The form and «Fjern» (url ''): errors are shown on the page. */
export const savePulseSettings = mutation({
  fn: (v: PulseSettingsInput) => apiSend('PUT', '/system/pulse', v, PulseSettings),
  invalidates: () => [['system', 'pulse']],
  silent: true
});

/** Always answers; `ok` says whether Pulse took the test. */
export const testPulse = mutation({
  fn: () => apiSend('POST', '/system/pulse/test', {}, PulseTestResult),
  invalidates: () => [],
  silent: true
});

/** Systemadministrasjon → Logg: filters as the page has them (empty: all). */
export type AuditFilter = { kind: AuditKind | ''; user: string; ip: string; problems: boolean };

/** Newest first, 50 at a time; the first page also has the last 7 days' summary. */
export const auditLogQuery = (filter: AuditFilter) =>
  infiniteQueryOptions({
    queryKey: ['system', 'audit', filter.kind, filter.user, filter.ip, filter.problems] as const,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (filter.kind) params.set('kind', filter.kind);
      if (filter.user) params.set('user', filter.user);
      if (filter.ip) params.set('ip', filter.ip);
      if (filter.problems) params.set('problems', '1');
      if (pageParam) params.set('before', String(pageParam));
      return apiGet(`/system/audit?${params}`, AuditLog, { signal });
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next,
    staleTime: 15_000
  });
