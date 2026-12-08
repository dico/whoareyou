// The offer of a passkey right after signing in with a password (lib/domain/SignIn.svelte),
// and the name a new passkey gets in Sikkerhet («Chrome på Windows»), so each one says which
// device or browser it lives on. A passkey made on the phone does not sign in on the PC by
// itself, so each device is offered its own; the password always works as well.
// The browser part (localStorage, WebAuthn) is in lib/api/passkey.ts.
import { t } from '#lib/i18n/i18n.svelte.ts';

/** «Ikke nå» waits this long on this device (as v1, utils/passkey.js). */
export const SNOOZE_DAYS = 30;

/** What the user agent says about the browser and the device, or null where it says nothing known. */
export function browserAndSystem(
  userAgent: string,
  touchPoints = 0
): { browser: string | null; system: string | null } {
  return { browser: browserOf(userAgent), system: systemOf(userAgent, touchPoints) };
}

// Order matters: Edge, Opera and Samsung Internet also say Chrome, and Chrome also says Safari.
function browserOf(ua: string): string | null {
  if (/Edg(e|A|iOS)?\//.test(ua)) return 'Edge';
  if (/OPR\/|Opera/.test(ua)) return 'Opera';
  if (/SamsungBrowser\//.test(ua)) return 'Samsung Internet';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'Firefox';
  if (/Chrome\/|CriOS\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return null;
}

function systemOf(ua: string, touchPoints: number): string | null {
  if (/iPhone/.test(ua)) return 'iPhone';
  // iPads ask for the desktop site and say Macintosh, but have a touch screen.
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return null;
}

/** The name in the list of passkeys: «Chrome på Windows», or what is known of it. */
export function passkeyName(userAgent: string, touchPoints = 0): string {
  const { browser, system } = browserAndSystem(userAgent, touchPoints);
  if (browser && system) return t('account.security.passkeyDevice', { browser, system });
  return browser ?? system ?? t('settings.unknownDevice');
}

/**
 * Whether the offer is waiting: «Ikke nå» until a date (ISO), or v1's «Ikke spør igjen på
 * denne enheten» ('never'). Anything else (nothing, or a date that is past) is not waiting.
 */
export function offerSnoozed(stored: string | null, now: Date): boolean {
  if (stored === 'never') return true;
  if (!stored) return false;
  const until = new Date(stored);
  return !Number.isNaN(until.getTime()) && until > now;
}

/** When «Ikke nå» ends, as stored. */
export function snoozeUntil(now: Date): string {
  const until = new Date(now);
  until.setDate(until.getDate() + SNOOZE_DAYS);
  return until.toISOString();
}
