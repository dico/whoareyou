// What a failure says to the person using the app. The family reads the app, so they never
// see an error as the browser, a library or the server put it («Load failed», «Internal
// server error», a list of zod issues): they get what happened and what to do, in their
// language. The error itself goes to the console, once.
//
// The server's own `error` text is never shown: it is English, from v1, and written for
// developers («Contact not found», «Invalid or missing: name»). Its `code` (or the status,
// when there is no code) says enough. Field errors (`fields`) still mark the input they are
// about, with a short text of ours (fieldErrors).
import type { ErrorCode } from '#contracts';
import { ApiError, NetworkError } from '#lib/api/client.ts';
import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';

/** An error whose message the app wrote for the user, in their language: shown as it is. */
export class ShownError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShownError';
  }
}

const BY_CODE: Readonly<Record<ErrorCode, MessageKey>> = {
  bad_request: 'errors.invalid',
  validation: 'errors.invalid',
  unauthorized: 'errors.signedOut',
  forbidden: 'errors.forbidden',
  not_found: 'errors.notFound',
  conflict: 'errors.conflict',
  too_large: 'errors.tooLarge',
  rate_limited: 'errors.rateLimited',
  upstream: 'errors.upstream',
  internal: 'errors.server'
};

const BY_STATUS: Readonly<Record<number, MessageKey>> = {
  400: 'errors.invalid',
  401: 'errors.signedOut',
  403: 'errors.forbidden',
  404: 'errors.notFound',
  409: 'errors.conflict',
  413: 'errors.tooLarge',
  422: 'errors.invalid',
  429: 'errors.rateLimited',
  502: 'errors.upstream'
};

function keyFor(error: ApiError): MessageKey {
  if (error.code) return BY_CODE[error.code];
  return BY_STATUS[error.status] ?? (error.status >= 500 ? 'errors.server' : 'errors.unknown');
}

const warned = new WeakSet<object>();

/** The raw error in the console, for whoever looks into it; once, as templates ask again. */
function warnOnce(error: unknown): void {
  if (typeof error === 'object' && error !== null) {
    if (warned.has(error)) return;
    warned.add(error);
  }
  console.warn('[error]', error);
}

/**
 * The failure in words for the user: what happened and what to do, as one or two short
 * sentences. Use it alone (a list that did not load) or as `{reason}` after what did not
 * work («Kunne ikke lagre. {reason}»).
 */
export function errorText(error: unknown): string {
  warnOnce(error);
  if (error instanceof ShownError) return error.message;
  if (error instanceof NetworkError) return t('ui.offline');
  if (error instanceof ApiError) return t(keyFor(error));
  return t('errors.unknown');
}

/** A field error from the server (zod's words, or v1's) as a short text of ours. */
export function fieldText(message: string): string {
  if (/required|received undefined|received null|>=\s?1 character/i.test(message)) {
    return t('errors.field.required');
  }
  if (/e-?mail/i.test(message)) return t('errors.field.email');
  if (/too (big|long)|<=\s?\d+ character/i.test(message)) return t('errors.field.tooLong');
  return t('errors.field.invalid');
}

/** The server's field errors, input name to our text, for a form to show by each input. */
export function fieldErrors(error: ApiError): Record<string, string> {
  warnOnce(error);
  return Object.fromEntries(
    Object.entries(error.fields ?? {}).map(([name, message]) => [name, fieldText(message)])
  );
}
