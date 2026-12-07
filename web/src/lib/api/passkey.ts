// Adding a passkey to the account and signing in with one (WebAuthn), and knowing which passkey
// belongs to this browser.
// The server makes the options and checks the answer (@simplewebauthn/server); the browser part
// is the platform's own API, converted to and from JSON here, so v2 needs no extra library.
// «This device» is remembered in localStorage the same way v1 does (utils/passkey.js).
import { PasskeyLoginOptions, PasskeyRegistrationOptions, SignedIn } from '#contracts';
import { apiOpen, apiSend } from './client.ts';

const hereKey = (userUuid: string) => `passkey.${userUuid}.credential`;

/** WebAuthn works here: a secure page in a browser that has it. */
export function passkeysSupported(): boolean {
  return window.isSecureContext && typeof window.PublicKeyCredential === 'function';
}

/** The id of the passkey made or used in this browser, if any ('1' when v1 did not know it). */
export function passkeyHere(userUuid: string): string | null {
  return localStorage.getItem(hereKey(userUuid));
}

export function forgetPasskeyHere(userUuid: string): void {
  localStorage.removeItem(hereKey(userUuid));
}

/** Someone has made or used a passkey in this browser: the sign-in screen offers it first. */
export function anyPasskeyHere(): boolean {
  return Object.keys(localStorage).some((key) => /^passkey\..+\.credential$/.test(key));
}

/** A name for the list, so nobody has to type one (as v1). */
export function guessDeviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Passkey';
}

function fromBase64url(text: string): ArrayBuffer {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function toBase64url(buffer: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The browser's credential as the RegistrationResponseJSON the server reads. */
function registrationJson(credential: PublicKeyCredential) {
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: toBase64url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      clientDataJSON: toBase64url(response.clientDataJSON),
      attestationObject: toBase64url(response.attestationObject),
      transports: response.getTransports?.() ?? []
    }
  };
}

/**
 * Asks the device for a new passkey and saves it on the account. Throws the browser's error
 * when the user cancels (a DOMException named NotAllowedError).
 */
export async function addPasskey(userUuid: string): Promise<void> {
  const options = await apiSend(
    'POST',
    '/auth/passkey/register-options',
    {},
    PasskeyRegistrationOptions
  );
  const publicKey = {
    ...options,
    challenge: fromBase64url(options.challenge),
    user: { ...options.user, id: fromBase64url(options.user.id) },
    excludeCredentials: options.excludeCredentials?.map((c) => ({
      ...c,
      id: fromBase64url(c.id)
    }))
  } as PublicKeyCredentialCreationOptions;
  const credential = (await navigator.credentials.create({
    publicKey
  })) as PublicKeyCredential | null;
  if (!credential) throw new DOMException('No passkey was made', 'NotAllowedError');
  await apiSend('POST', '/auth/passkey/register', {
    credential: registrationJson(credential),
    deviceName: guessDeviceName()
  });
  localStorage.setItem(hereKey(userUuid), credential.id);
}

/** The browser's credential as the AuthenticationResponseJSON the server reads. */
function authenticationJson(credential: PublicKeyCredential) {
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: toBase64url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      clientDataJSON: toBase64url(response.clientDataJSON),
      authenticatorData: toBase64url(response.authenticatorData),
      signature: toBase64url(response.signature),
      userHandle: response.userHandle ? toBase64url(response.userHandle) : undefined
    }
  };
}

/**
 * Signs in with a passkey on this device (no e-mail needed: the device offers the ones it
 * has). A passkey is the second factor itself, so no code is asked for. Throws the browser's
 * error when the user cancels (a DOMException named NotAllowedError).
 */
export async function signInWithPasskey(): Promise<SignedIn> {
  const options = await apiOpen('/auth/passkey/login-options', {}, PasskeyLoginOptions);
  const publicKey = {
    ...options,
    challenge: fromBase64url(options.challenge),
    allowCredentials: options.allowCredentials?.map((c) => ({ ...c, id: fromBase64url(c.id) }))
  } as PublicKeyCredentialRequestOptions;
  const credential = (await navigator.credentials.get({
    publicKey
  })) as PublicKeyCredential | null;
  if (!credential) throw new DOMException('No passkey was chosen', 'NotAllowedError');
  const signedIn = await apiOpen(
    '/auth/passkey/login',
    { credential: authenticationJson(credential), challenge: options.challenge },
    SignedIn
  );
  localStorage.setItem(hereKey(signedIn.user.uuid), credential.id);
  return signedIn;
}
