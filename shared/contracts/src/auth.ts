import { z } from 'zod';
import { Timestamp } from './common.ts';
import { HouseholdRole, NO_PERMISSIONS, Permissions } from './permissions.ts';

/** GET /api/auth/me: the signed-in user in the active tenant. */
export const Me = z.object({
  user: z.object({
    uuid: z.string(),
    email: z.string().nullable(),
    first_name: z.string(),
    last_name: z.string(),
    role: HouseholdRole,
    is_system_admin: z.boolean(),
    language: z.string().nullable(),
    /** Thumbnail path of the linked contact's primary photo, under /uploads. */
    avatar: z.string().nullable(),
    linked_contact_uuid: z.string().nullable(),
    tenant_name: z.string().optional(),
    tenant_uuid: z.string().optional(),
    show_sensitive: z.boolean(),
    sensitive_until: Timestamp.nullable()
  }),
  /**
   * What the user may do in the active household (their role there and its permissions).
   * Missing (an older server): nothing, so screens offer nothing the server may refuse.
   */
  permissions: Permissions.default(NO_PERMISSIONS)
});
export type Me = z.infer<typeof Me>;

/**
 * A finished sign-in (POST /api/auth/login, /2fa/verify, /2fa/email/verify, /passkey/login,
 * /invitation/accept): the access token and who signed in. The refresh token is in the httpOnly
 * cookie the same answer sets, never in the body (docs/security-auth.md, «Session cookie»).
 * must_change_password is set when the password came in a welcome e-mail (v1's invitation).
 */
export const SignedIn = z.object({
  token: z.string(),
  must_change_password: z.boolean().optional(),
  user: z.object({
    uuid: z.string(),
    email: z.string().nullable(),
    first_name: z.string(),
    last_name: z.string(),
    role: HouseholdRole,
    is_system_admin: z.boolean()
  })
});
export type SignedIn = z.infer<typeof SignedIn>;

/**
 * POST /api/auth/login { email, password }: signed in, or one more step first. A code from
 * the authenticator app (or a backup code), a code sent by e-mail (outside the trusted
 * network, without the app), or «set up two-factor first» when neither can be used.
 */
export const LoginStep = z.union([
  SignedIn,
  z.object({ requires_2fa: z.literal(true), challengeToken: z.string() }),
  z.object({
    requires_email_code: z.literal(true),
    challengeToken: z.string(),
    email_hint: z.string()
  }),
  z.object({ requires_2fa_setup: z.literal(true), challengeToken: z.string() })
]);
export type LoginStep = z.infer<typeof LoginStep>;

/** POST /api/auth/2fa/email/resend { challengeToken }: a new code is on its way. */
export const EmailCodeResent = z.object({ sent: z.boolean(), email_hint: z.string() });
export type EmailCodeResent = z.infer<typeof EmailCodeResent>;

/**
 * GET /api/system/registration-status (no login): whether «forgot password» is on. v2 never
 * offers registration, whatever `enabled` says: an invitation is the only way in.
 */
export const SignInOptions = z.object({ enabled: z.boolean(), password_reset: z.boolean() });
export type SignInOptions = z.infer<typeof SignInOptions>;

/** POST /api/auth/forgot-password (no login): the same answer whether the address is known. */
export const PasswordResetRequest = z.object({ email: z.string().trim().min(1).max(255) });
export type PasswordResetRequest = z.infer<typeof PasswordResetRequest>;

/**
 * POST /api/auth/reset-password (no login): the token from the link in the e-mail
 * (/v2/reset-password#<token>) and the new password, at least 8 characters. Answers
 * { message }; signed out everywhere, the account signs in again with the new password.
 */
export const PasswordResetInput = z.object({
  token: z.string().trim().min(1).max(200),
  password: z.string().min(8).max(255)
});
export type PasswordResetInput = z.infer<typeof PasswordResetInput>;

/** POST /api/auth/passkey/login-options (no login): the WebAuthn request for the browser. */
export const PasskeyLoginOptions = z.looseObject({
  challenge: z.string(),
  allowCredentials: z
    .array(z.looseObject({ id: z.string(), type: z.literal('public-key') }))
    .optional()
});
export type PasskeyLoginOptions = z.infer<typeof PasskeyLoginOptions>;
