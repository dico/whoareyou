import { api } from '../api/client.js';

// Passkeys on this device. Shared by the login page (a gentle, skippable offer
// after a password login) and Profile → Security.
//
// What we remember lives in localStorage, per user, and never leaves the browser:
//   passkey.<userUuid>.credential — id of the passkey created or used here ('1' if unknown)
//   passkey.<userUuid>.offer      — 'never', or an ISO date: don't offer again before then

const SNOOZE_DAYS = 30;
const key = (user, what) => `passkey.${user?.uuid || 'anon'}.${what}`;

/** WebAuthn in a secure context, with the browser library loaded. */
export function passkeysSupported() {
  const secure = location.protocol === 'https:' || location.hostname === 'localhost';
  return secure && !!window.PublicKeyCredential && typeof SimpleWebAuthnBrowser !== 'undefined';
}

/** Built-in unlock (Face ID, fingerprint, Windows Hello, screen lock PIN) is set up. */
export async function hasBuiltInAuthenticator() {
  if (!passkeysSupported()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function rememberPasskeyHere(user, credentialId) {
  localStorage.setItem(key(user, 'credential'), credentialId || '1');
}
export function passkeyCredentialHere(user) {
  return localStorage.getItem(key(user, 'credential'));
}
export function forgetPasskeyHere(user) {
  localStorage.removeItem(key(user, 'credential'));
}

/** Someone has created or used a passkey in this browser (any user). */
export function anyPasskeyHere() {
  return Object.keys(localStorage).some(k => /^passkey\..+\.credential$/.test(k));
}

/**
 * Offer a passkey after a password login? Only on devices with a built-in
 * unlock, when no passkey is known here, and not if the user said "not now"
 * (snoozed) or "don't ask again" on this device.
 */
export async function shouldOfferPasskey(user) {
  if (!user?.uuid || passkeyCredentialHere(user)) return false;
  const offer = localStorage.getItem(key(user, 'offer'));
  if (offer === 'never') return false;
  if (offer && new Date(offer) > new Date()) return false;
  return hasBuiltInAuthenticator();
}

export function snoozePasskeyOffer(user) {
  const until = new Date();
  until.setDate(until.getDate() + SNOOZE_DAYS);
  localStorage.setItem(key(user, 'offer'), until.toISOString());
}
export function stopPasskeyOffer(user) {
  localStorage.setItem(key(user, 'offer'), 'never');
}

/** A recognisable name for the passkey list, so nobody has to type one. */
export function guessDeviceName() {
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

/** Registration options, fetched ahead so a tap can open the system dialog at once. */
export function fetchPasskeyOptions() {
  return api.post('/auth/passkey/register-options', {});
}

/**
 * Create a passkey for the logged-in user on this device. Resolves to
 * 'created', 'exists' (this device already holds one for the user) or
 * 'cancelled' (the system dialog was closed). Other failures throw.
 *
 * Pass options from fetchPasskeyOptions() when you can: Safari only opens the
 * passkey dialog shortly after the tap, so a slow fetch first can make it fail.
 */
export async function createPasskey(user, options = null) {
  if (!options) options = await fetchPasskeyOptions();
  let credential;
  try {
    credential = await SimpleWebAuthnBrowser.startRegistration({ optionsJSON: options });
  } catch (err) {
    if (err.name === 'NotAllowedError' || err.name === 'AbortError') return 'cancelled';
    if (err.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || err.name === 'InvalidStateError') {
      rememberPasskeyHere(user);
      return 'exists';
    }
    throw err;
  }
  await api.post('/auth/passkey/register', { credential, deviceName: guessDeviceName() });
  rememberPasskeyHere(user, credential.id);
  return 'created';
}
