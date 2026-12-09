// Adding a passkey to the account and signing in with one (WebAuthn), and knowing which passkey
// belongs to this browser.
// The server makes the options and checks the answer (@simplewebauthn/server); the browser part
// is the platform's own API, converted to and from JSON here, so v2 needs no extra library.
// «This device» and «Ikke nå» on the offer after signing in are remembered in localStorage,
// per user, with the same keys as v1 (utils/passkey.js), so v1 and v2 agree.
import { PasskeyLoginOptions, PasskeyRegistrationOptions, SignedIn } from '#contracts';
import { apiOpen, apiSend } from './client.ts';

const hereKey = (userUuid: string) => `passkey.${userUuid}.credential`;
const offerKey = (userUuid: string) => `passkey.${userUuid}.offer`;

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

/** The device can unlock with a face, a finger or its PIN (Windows Hello, Face ID, …). */
export async function hasBuiltInUnlock(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** What «Ikke nå» stored for this user on this device (lib/domain/passkey-offer.ts reads it). */
export function passkeyOfferState(userUuid: string): string | null {
  return localStorage.getItem(offerKey(userUuid));
}

export function snoozePasskeyOffer(userUuid: string, until: string): void {
  localStorage.setItem(offerKey(userUuid), until);
}

/** This device already holds a passkey for the user that was not known here (v1 does the same). */
export function rememberPasskeyHere(userUuid: string): void {
  if (!passkeyHere(userUuid)) localStorage.setItem(hereKey(userUuid), '1');
}

function fromBase64url(text: string): ArrayBuffer {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/**
 * The options as plain data. Password managers (Bitwarden, 1Password, …) take over
 * navigator.credentials and send the options on with postMessage, which cannot copy a proxy
 * (Svelte's $state): «[object Object] could not be cloned». The browser itself reads proxies.
 */
function plain<T>(options: T): T {
  return JSON.parse(JSON.stringify(options)) as T;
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
 * The options for a new passkey. Fetched ahead where a tap starts it (the offer after signing
 * in): Safari opens the passkey dialog only right after the tap, so a slow fetch first can
 * make it fail. The server keeps the challenge for five minutes.
 */
export function passkeyOptions(): Promise<PasskeyRegistrationOptions> {
  return apiSend('POST', '/auth/passkey/register-options', {}, PasskeyRegistrationOptions);
}

/**
 * Asks the device for a new passkey and saves it on the account with the given name
 * («Chrome på Windows», lib/domain/passkey-offer.ts). Throws the browser's error when the
 * user cancels (a DOMException named NotAllowedError), and InvalidStateError when this
 * device already has a passkey for the user.
 */
export async function addPasskey(
  userUuid: string,
  deviceName: string,
  ready?: PasskeyRegistrationOptions
): Promise<void> {
  const options = plain(ready ?? (await passkeyOptions()));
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
    deviceName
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
  const options = plain(await apiOpen('/auth/passkey/login-options', {}, PasskeyLoginOptions));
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
