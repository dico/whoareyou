import { z } from 'zod';
import { Timestamp } from './common.ts';
import { HouseholdRole } from './permissions.ts';
import { AuditPlace } from './system-admin.ts';

// The signed-in user's own account: profile, language, sensitive mode, security
// (password, two-factor, passkeys, sessions), households and API tokens for AI agents.
// The routes are v1's (/api/auth/*, /api/api-tokens); v2 uses them as they are.

/**
 * PUT /api/auth/profile: only what is sent changes. The e-mail must be free, and a new one
 * needs the current password (it is what the user signs in with, and gets reset links on).
 */
export const ProfilePatch = z.object({
  first_name: z.string().trim().min(1).max(100).optional(),
  last_name: z.string().trim().max(100).optional(),
  email: z.string().trim().min(1).max(255).optional(),
  current_password: z.string().max(200).optional()
});
export type ProfilePatch = z.infer<typeof ProfilePatch>;

/** The answer to PUT /api/auth/profile. The tenant is the user's home tenant. */
export const ProfileSaved = z.object({
  user: z.object({
    uuid: z.string(),
    email: z.string().nullable(),
    first_name: z.string(),
    last_name: z.string(),
    role: HouseholdRole,
    is_system_admin: z.boolean(),
    language: z.string().nullable(),
    tenant_name: z.string(),
    tenant_uuid: z.string()
  })
});
export type ProfileSaved = z.infer<typeof ProfileSaved>;

export const Language = z.enum(['nb', 'en']);
export type Language = z.infer<typeof Language>;

/** PATCH /api/auth/language */
export const LanguageInput = z.object({ language: Language });
export type LanguageInput = z.infer<typeof LanguageInput>;

/**
 * POST /api/auth/sensitive-mode: for this session (device) only. `durationMinutes` defaults
 * to 4 hours; v1 sends 50 years for «until I turn it off».
 */
export const SensitiveModeInput = z.object({
  enabled: z.boolean(),
  durationMinutes: z.number().positive().optional()
});
export type SensitiveModeInput = z.infer<typeof SensitiveModeInput>;

export const SensitiveModeSaved = z.object({
  show_sensitive: z.boolean(),
  sensitive_until: Timestamp.nullable()
});
export type SensitiveModeSaved = z.infer<typeof SensitiveModeSaved>;

/** POST /api/auth/change-password: signs out every other session. */
export const PasswordChange = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8)
});
export type PasswordChange = z.infer<typeof PasswordChange>;

/** GET /api/auth/sessions: the user's signed-in devices, the newest activity first. */
export const AccountSession = z.object({
  uuid: z.string(),
  device_label: z.string().nullable(),
  ip_address: z.string().nullable(),
  last_activity_at: Timestamp.nullable(),
  created_at: Timestamp,
  is_current: z.boolean(),
  /** Two letters, when the country database knows the address (not on the local network). */
  country_code: z.string().nullable()
});
export type AccountSession = z.infer<typeof AccountSession>;

export const AccountSessions = z.object({ sessions: z.array(AccountSession) });
export type AccountSessions = z.infer<typeof AccountSessions>;

/**
 * GET /api/auth/login-history: the user's own recent sign-ins and failed attempts, newest
 * first, from audit_log (login.success, login.fail). Only rows with their own user id.
 */
export const LoginAttempt = z.object({
  at: Timestamp,
  ok: z.boolean(),
  /** For a sign-in: password, password+totp, password+backup_code, password+email_code, passkey. */
  method: z.string().nullable(),
  /** For a failure: bad_password, bad_totp, locked, bad_passkey … (the log's reasons). */
  reason: z.string().nullable(),
  ip_address: z.string().nullable(),
  /** The local network, or a country (ISO code, null when not known). */
  place: AuditPlace.nullable(),
  /** «Chrome 131 on Windows 10», or the client's own name. */
  device: z.string().nullable()
});
export type LoginAttempt = z.infer<typeof LoginAttempt>;

export const LoginHistory = z.object({ attempts: z.array(LoginAttempt) });
export type LoginHistory = z.infer<typeof LoginHistory>;

/** GET /api/auth/2fa/status */
export const TwoFactorStatus = z.object({ enabled: z.boolean() });
export type TwoFactorStatus = z.infer<typeof TwoFactorStatus>;

/** POST /api/auth/2fa/setup: the secret to add to an authenticator app, as text and QR. */
export const TwoFactorSetup = z.object({
  secret: z.string(),
  /** A data: URL with the QR code picture. */
  qrCode: z.string(),
  uri: z.string()
});
export type TwoFactorSetup = z.infer<typeof TwoFactorSetup>;

/** POST /api/auth/2fa/enable { code } and /2fa/disable { password } */
export const TwoFactorCode = z.object({ code: z.string().trim().min(6).max(10) });
export type TwoFactorCode = z.infer<typeof TwoFactorCode>;

/** The backup codes are shown this once. */
export const TwoFactorEnabled = z.object({
  enabled: z.literal(true),
  backupCodes: z.array(z.string())
});
export type TwoFactorEnabled = z.infer<typeof TwoFactorEnabled>;

export const TwoFactorDisable = z.object({ password: z.string().min(1) });
export type TwoFactorDisable = z.infer<typeof TwoFactorDisable>;

/** GET /api/auth/passkeys */
export const Passkey = z.object({
  id: z.number().int(),
  /** Public: the browser knows it, so the app can mark «this device». */
  credential_id: z.string(),
  device_name: z.string().nullable(),
  last_used_at: Timestamp.nullable(),
  created_at: Timestamp
});
export type Passkey = z.infer<typeof Passkey>;

export const Passkeys = z.object({ passkeys: z.array(Passkey) });
export type Passkeys = z.infer<typeof Passkeys>;

/**
 * POST /api/auth/passkey/register-options: WebAuthn's PublicKeyCredentialCreationOptionsJSON.
 * Binary fields are base64url; the rest is passed to the browser as it is.
 */
export const PasskeyRegistrationOptions = z.looseObject({
  challenge: z.string(),
  user: z.looseObject({ id: z.string(), name: z.string(), displayName: z.string() }),
  excludeCredentials: z
    .array(z.looseObject({ id: z.string(), type: z.literal('public-key') }))
    .optional()
});
export type PasskeyRegistrationOptions = z.infer<typeof PasskeyRegistrationOptions>;

/** GET /api/auth/my-tenants: the households the user belongs to. */
export const MyTenants = z.object({
  tenants: z.array(
    z.object({ uuid: z.string(), name: z.string(), role: HouseholdRole })
  ),
  current_uuid: z.string().optional()
});
export type MyTenants = z.infer<typeof MyTenants>;

/** POST /api/auth/switch-tenant { tenant_uuid }: a new access token for that household. */
export const SwitchTenantResult = z.object({
  token: z.string(),
  tenant: z.object({ uuid: z.string(), name: z.string() })
});
export type SwitchTenantResult = z.infer<typeof SwitchTenantResult>;

export const ApiTokenScope = z.enum(['read', 'write']);
export type ApiTokenScope = z.infer<typeof ApiTokenScope>;

/** One API token for an AI agent. The token itself is never sent again after it is made. */
export const ApiToken = z.object({
  uuid: z.string(),
  name: z.string(),
  scope: ApiTokenScope,
  /** The first characters, to tell keys apart. */
  token_prefix: z.string(),
  status: z.enum(['active', 'expired', 'revoked']),
  expires_at: Timestamp,
  revoked_at: Timestamp.nullable(),
  last_used_at: Timestamp.nullable(),
  last_used_ip: z.string().nullable(),
  request_count: z.number().int(),
  /** The addresses the key works from (comma-separated IPv4, IPv4 CIDR, IPv6); null: anywhere. */
  allowed_ips: z.string().nullable(),
  created_at: Timestamp
});
export type ApiToken = z.infer<typeof ApiToken>;

/** GET /api/api-tokens (admins): the user's keys in this tenant, and what a new one may be. */
export const ApiTokens = z.object({
  tokens: z.array(ApiToken),
  /** Allowed lifetimes in hours. */
  lifetimes: z.array(z.number().int()),
  scopes: z.array(ApiTokenScope),
  /** The address this request came from, as a hint for `allowed_ips`. */
  client_ip: z.string()
});
export type ApiTokens = z.infer<typeof ApiTokens>;

/** POST /api/api-tokens */
export const ApiTokenInput = z.object({
  /** Longer names are cut at 100 characters, as v1 does. */
  name: z
    .string()
    .trim()
    .min(1)
    .transform((name) => name.slice(0, 100)),
  scope: ApiTokenScope,
  hours: z.coerce.number().int().positive(),
  /** Lock the key to these addresses (comma-separated); empty or left out: anywhere. */
  allowed_ips: z.string().trim().max(1000).optional()
});
export type ApiTokenInput = z.infer<typeof ApiTokenInput>;

/** The new key with the token, shown once. */
export const ApiTokenCreated = ApiToken.extend({ token: z.string() });
export type ApiTokenCreated = z.infer<typeof ApiTokenCreated>;

/** GET /api/api-tokens/:uuid/activity: what the key did, newest first (from the audit log). */
export const ApiTokenActivity = z.object({
  activity: z.array(
    z.object({
      action: z.string(),
      details: z.record(z.string(), z.unknown()).nullable(),
      ip_address: z.string().nullable(),
      created_at: Timestamp
    })
  )
});
export type ApiTokenActivity = z.infer<typeof ApiTokenActivity>;
