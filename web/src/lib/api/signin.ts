// Signing in, a new password by link, and accepting an invitation: the calls made without a
// login (apiOpen, publicGet), and keeping the login that comes back. The screens are
// lib/domain/SignIn.svelte, routes/reset-password and routes/invite. Only household members
// sign in; there is no registration in v2.
import { queryOptions, type QueryClient } from '@tanstack/svelte-query';
import {
  EmailCodeResent,
  InvitationInfo,
  LoginStep,
  SignedIn,
  SignInOptions,
  type InvitationAccept,
  type InvitationLookup,
  type PasswordResetInput
} from '#contracts';
import { storeLogin } from './auth.ts';
import { apiOpen, apiSend, publicGet } from './client.ts';
import { signedInHere } from './session.svelte.ts';

/** Whether «Glemt passordet?» is offered (a system setting). */
export const signInOptionsQuery = () =>
  queryOptions({
    queryKey: ['sign-in-options'] as const,
    queryFn: ({ signal }) => publicGet('/system/registration-status', SignInOptions, { signal }),
    staleTime: Infinity
  });

export const logIn = (email: string, password: string) =>
  apiOpen('/auth/login', { email: email.trim(), password }, LoginStep);

/** The code from the authenticator app, or a backup code. */
export const verifyAppCode = (challengeToken: string, code: string) =>
  apiOpen('/auth/2fa/verify', { challengeToken, code }, SignedIn);

export const verifyEmailCode = (challengeToken: string, code: string) =>
  apiOpen('/auth/2fa/email/verify', { challengeToken, code }, SignedIn);

export const resendEmailCode = (challengeToken: string) =>
  apiOpen('/auth/2fa/email/resend', { challengeToken }, EmailCodeResent);

/** Always answers the same, so nobody learns which addresses have an account. */
export async function forgotPassword(email: string): Promise<void> {
  await apiOpen('/auth/forgot-password', { email: email.trim() }, { parse: () => undefined });
}

/**
 * The new password, with the token from the link (/reset-password#<token>). The account is
 * signed out everywhere and signs in again; an unknown, used or expired link is a 400 whose
 * `fields` has `token`.
 */
export async function resetPassword(body: PasswordResetInput): Promise<void> {
  await apiOpen('/auth/reset-password', body, { parse: () => undefined });
}

export const lookupInvitation = (body: InvitationLookup) =>
  apiOpen('/auth/invitation', body, InvitationInfo);

/** What an invitation link is for. Unknown links are 404 (an ApiError). */
export const invitationQuery = (token: string) =>
  queryOptions({
    queryKey: ['invitation', token] as const,
    queryFn: () => lookupInvitation({ token }),
    retry: false,
    staleTime: Infinity
  });

export const acceptInvitation = (body: InvitationAccept) =>
  apiOpen('/auth/invitation/accept', body, SignedIn);

/** Keeps the access token (the refresh token came as a cookie). The page shows once `enter` is called. */
export function keep(signedIn: SignedIn): void {
  storeLogin(signedIn.token);
}

/** Shows the app: the page behind the sign-in screen, with everything fetched again. */
export function enter(queryClient: QueryClient): void {
  signedInHere(queryClient);
}

/** The first password came by e-mail (v1's invitation): swap it before going on. */
export const changeFirstPassword = (current: string, next: string) =>
  apiSend('POST', '/auth/change-password', { current_password: current, new_password: next });
