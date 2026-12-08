// The steps of signing in (lib/domain/SignIn.svelte): e-mail and password, then maybe a code
// from the authenticator app or by e-mail, a note that two-factor must be set up first, or a
// new password when the first one came by e-mail. «Glemt passordet?» is a step of its own.
// After a password, the device may be offered a passkey (lib/domain/passkey-offer.ts).
import type { LoginStep, SignedIn } from '#contracts';

export type Step =
  | { kind: 'password' }
  | { kind: 'appCode'; challenge: string }
  | { kind: 'emailCode'; challenge: string; hint: string }
  | { kind: 'setup' }
  | { kind: 'newPassword' }
  | { kind: 'forgot' }
  | { kind: 'passkeyOffer'; userUuid: string };

/** What the password led to: signed in, or the next step. */
export function afterPassword(result: LoginStep): SignedIn | Step {
  if ('token' in result) return result;
  if ('requires_2fa' in result) return { kind: 'appCode', challenge: result.challengeToken };
  if ('requires_email_code' in result) {
    return { kind: 'emailCode', challenge: result.challengeToken, hint: result.email_hint };
  }
  return { kind: 'setup' };
}

export function isSignedIn(value: SignedIn | Step): value is SignedIn {
  return 'token' in value;
}

/** Codes are typed or pasted with spaces ("123 456"). */
export function cleanCode(text: string): string {
  return text.replace(/\s+/g, '');
}

/** The server's own rule (utils/validation.js). */
export const MIN_PASSWORD = 8;
