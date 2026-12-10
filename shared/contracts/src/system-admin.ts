import { z } from 'zod';
import { Timestamp } from './common.ts';
import { HouseholdRole } from './permissions.ts';

// System administration (system admins only, whatever their role in a household): every
// household, the system's settings, e-mail (SMTP), and who may reach the app at all (the
// IP and country whitelists). The routes are v1's (/api/system, and GET /api/auth/tenants);
// v1 and v2 call the same services (domain/auth/system.ts and system-settings.ts).

/** One household in GET /api/auth/tenants, by name. */
export const SystemHousehold = z.object({
  uuid: z.string(),
  name: z.string(),
  /** The family portal is on there (v1, phase 8). */
  portal_enabled: z.boolean(),
  created_at: Timestamp,
  /** Accounts whose home it is. */
  user_count: z.number().int(),
  /** People in it, not in the bin. */
  contact_count: z.number().int(),
  /** Your home household, or the one you are in now: it cannot be deleted from here. */
  yours: z.boolean()
});
export type SystemHousehold = z.infer<typeof SystemHousehold>;

export const SystemHouseholds = z.object({ tenants: z.array(SystemHousehold) });
export type SystemHouseholds = z.infer<typeof SystemHouseholds>;

/**
 * POST /api/system/tenants: a new household with its first admin. With an e-mail the admin
 * can sign in (the password is made when it is left out, and not shown); without one the
 * admin is stored without login.
 */
export const SystemHouseholdCreate = z.object({
  tenant_name: z.string().trim().min(1).max(255),
  admin_first_name: z.string().trim().min(1).max(100),
  admin_last_name: z.string().trim().max(100).nullish(),
  admin_email: z.string().trim().max(255).nullish(),
  admin_password: z.string().max(255).nullish()
});
export type SystemHouseholdCreate = z.infer<typeof SystemHouseholdCreate>;

export const SystemHouseholdCreated = z.object({
  tenant: z.object({ uuid: z.string(), name: z.string() }),
  admin: z.object({ uuid: z.string(), email: z.string().nullable() })
});
export type SystemHouseholdCreated = z.infer<typeof SystemHouseholdCreated>;

/** One account in GET /api/system/tenants/:uuid/members: those whose home it is. */
export const SystemHouseholdMember = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  email: z.string().nullable(),
  role: HouseholdRole,
  is_active: z.boolean()
});
export type SystemHouseholdMember = z.infer<typeof SystemHouseholdMember>;

/** Admins first, then by first name. */
export const SystemHouseholdMembers = z.object({ members: z.array(SystemHouseholdMember) });
export type SystemHouseholdMembers = z.infer<typeof SystemHouseholdMembers>;

/**
 * POST /api/system/tenants/:uuid/reset-password: a new password for one account (or, without
 * `user_uuid`, every active admin there, as v1 did). They are signed out everywhere and told
 * by e-mail.
 */
export const SystemPasswordReset = z.object({
  user_uuid: z.string().nullish(),
  new_password: z.string().min(8).max(255)
});
export type SystemPasswordReset = z.infer<typeof SystemPasswordReset>;

export const SystemPasswordResetDone = z.object({
  message: z.string(),
  /** Who got the new password: their e-mail, or the first name without one. */
  admins: z.array(z.string())
});
export type SystemPasswordResetDone = z.infer<typeof SystemPasswordResetDone>;

/** POST /api/system/tenants/:uuid/delete: your own password, to confirm. */
export const SystemHouseholdDelete = z.object({ admin_password: z.string().min(1) });
export type SystemHouseholdDelete = z.infer<typeof SystemHouseholdDelete>;

/** GET /api/system/settings */
export const SystemSettings = z.object({
  /** Anyone may make a new household from the sign-in page (v1's; v2 never offers it). */
  registration_enabled: z.boolean(),
  /** «Glemt passordet?» on the sign-in page, by e-mail. */
  password_reset_enabled: z.boolean(),
  /** The family portal, for the whole system (v1, phase 8). */
  portal_enabled: z.boolean()
});
export type SystemSettings = z.infer<typeof SystemSettings>;

/** PUT /api/system/settings: only what is sent changes. */
export const SystemSettingsPatch = SystemSettings.partial();
export type SystemSettingsPatch = z.infer<typeof SystemSettingsPatch>;

/** The SMTP password as GET /api/system/smtp shows it when there is one. Sent back, it keeps it. */
export const MAIL_PASSWORD_MASK = '••••••••';

/** GET /api/system/smtp. Not configured: empty fields and port 587. */
export const MailSettings = z.object({
  configured: z.boolean(),
  host: z.string(),
  port: z.number().int(),
  /** SSL/TLS from the start (port 465); otherwise STARTTLS when the server offers it. */
  secure: z.boolean(),
  user: z.string(),
  /** MAIL_PASSWORD_MASK when there is a password, otherwise empty. */
  pass: z.string(),
  from: z.string(),
  /** E-mail to a user when they sign in on a new device or from a new address. */
  login_notify: z.boolean()
});
export type MailSettings = z.infer<typeof MailSettings>;

/**
 * PUT /api/system/smtp. `host` empty clears the SMTP settings (v1's «Fjern konfigurasjon»);
 * `host` left out changes only what is sent (login_notify alone). The password is kept when
 * it is left out, empty or the mask.
 */
export const MailSettingsInput = z.object({
  host: z.string().trim().max(255).optional(),
  port: z.coerce.number().int().min(1).max(65535).optional(),
  secure: z.boolean().optional(),
  user: z.string().trim().max(255).optional(),
  pass: z.string().max(255).optional(),
  from: z.string().trim().max(255).optional(),
  login_notify: z.boolean().optional()
});
export type MailSettingsInput = z.infer<typeof MailSettingsInput>;

export const MailSaved = z.object({ configured: z.boolean(), message: z.string() });
export type MailSaved = z.infer<typeof MailSaved>;

/**
 * POST /api/system/smtp/test: connects, and sends a test e-mail to you. Always 200: `ok`
 * says whether it worked, and `error` what the mail server said.
 */
export const MailTestResult = z.object({
  ok: z.boolean(),
  message: z.string().optional(),
  /** Where the test e-mail went. */
  sent_to: z.string().optional(),
  error: z.string().optional()
});
export type MailTestResult = z.infer<typeof MailTestResult>;

/** One thing the app checks about itself (backend platform/health-checks.ts). */
export const HealthCheck = z.object({
  /** Stable: database, mail, job.<name>, storage. */
  key: z.string(),
  name: z.string(),
  ok: z.boolean(),
  severity: z.enum(['info', 'warning', 'critical']).optional(),
  title: z.string().optional(),
  message: z.string().optional()
});
export type HealthCheck = z.infer<typeof HealthCheck>;

/**
 * GET /api/system/pulse: where the app reports its checks (Pulse's «App events»), how the
 * last report went, and the checks as they are now. `from: 'env'` means the server sets it
 * (PULSE_EVENTS_URL / PULSE_EVENTS_KEY) and the page cannot change it. The key is never
 * sent, only MAIL_PASSWORD_MASK when there is one.
 */
export const PulseSettings = z.object({
  configured: z.boolean(),
  from: z.enum(['env', 'settings']).nullable(),
  url: z.string(),
  key: z.string(),
  every_minutes: z.number().int(),
  last_report: z
    .object({
      at: Timestamp,
      sent: z.number().int(),
      /** Why the last report stopped: the key refused, Pulse busy, or not reached. */
      stopped: z.enum(['refused', 'busy', 'unreachable']).nullable()
    })
    .nullable(),
  checks: z.array(HealthCheck)
});
export type PulseSettings = z.infer<typeof PulseSettings>;

/** PUT /api/system/pulse. Empty url clears it; the key is kept when left out or the mask. */
export const PulseSettingsInput = z.object({
  url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === '' || /^https?:\/\/\S+$/.test(v), 'Must be an http(s) address'),
  key: z.string().trim().max(200).optional()
});
export type PulseSettingsInput = z.infer<typeof PulseSettingsInput>;

/** POST /api/system/pulse/test. Always 200: `ok`, or `reason`; `note` is Pulse's (no rule covers the app). */
export const PulseTestResult = z.object({
  ok: z.boolean(),
  reason: z.enum(['not_configured', 'refused', 'busy', 'unreachable']).optional(),
  note: z.string().nullable().optional()
});
export type PulseTestResult = z.infer<typeof PulseTestResult>;

/**
 * GET /api/system/ip-security: who may reach the app at all (every request, not only the
 * sign-in; docs/security.md, IP Security). Empty: nothing is restricted.
 */
export const AccessSettings = z.object({
  /** ipgeolocation.io, for the country whitelist. */
  ipgeo_api_key: z.string(),
  /** ISO codes, comma-separated («NO, SE»). Only used when the IP whitelist is empty. */
  login_country_whitelist: z.string(),
  /** Addresses and IPv4 ranges (CIDR), comma-separated. */
  login_ip_whitelist: z.string(),
  /** The address this request came from, as the server sees it. */
  client_ip: z.string()
});
export type AccessSettings = z.infer<typeof AccessSettings>;

/**
 * PUT /api/system/ip-security: only what is sent changes. Refused (409, with the field) when
 * the result would shut out the request's own address, and (400) when a country whitelist
 * has no API key, since every request from outside the local network would then be refused.
 */
export const AccessSettingsPatch = z.object({
  ipgeo_api_key: z.string().trim().max(255).optional(),
  login_country_whitelist: z.string().trim().max(1000).optional(),
  login_ip_whitelist: z.string().trim().max(2000).optional()
});
export type AccessSettingsPatch = z.infer<typeof AccessSettingsPatch>;

/** POST /api/system/ip-security/test: the key sent (or the saved one), on an address. */
export const GeoTestInput = z.object({
  api_key: z.string().trim().max(255).optional(),
  ip: z.string().trim().max(64).optional()
});
export type GeoTestInput = z.infer<typeof GeoTestInput>;

/**
 * Where the address is. From the local network the request's own address cannot be looked up,
 * so a public one (8.8.8.8) is, to check the key (`is_local_network`).
 */
export const GeoTestResult = z.object({
  tested_ip: z.string(),
  is_local_network: z.boolean(),
  /** ISO code, or LOCAL for an address on the local network. */
  country_code: z.string(),
  country_name: z.string().nullable(),
  city: z.string().nullable(),
  isp: z.string().nullable(),
  /** Answered from the 30-day cache, without asking ipgeolocation.io. */
  cached: z.boolean()
});
export type GeoTestResult = z.infer<typeof GeoTestResult>;
