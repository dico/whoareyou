import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorBody } from '#contracts';
import { ApiError, NetworkError, errorFrom } from '#lib/api/client.ts';
import nb from '#locales/nb.json';
import { errorText, fieldErrors, fieldText, ShownError } from './error-text.ts';

const E = nb.errors;

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('did not throw');
}

// The raw errors go to console.warn: kept out of the test output.
const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
afterEach(() => warn.mockClear());
afterAll(() => warn.mockRestore());

describe('errorText', () => {
  it('says no answer in words, not the browser’s', () => {
    expect(errorText(new NetworkError(new TypeError('Load failed')))).toBe(nb.ui.offline);
  });

  it('goes by the code, never the server’s text', () => {
    const cases: [ApiError, string][] = [
      [errorFrom(404, { error: 'Contact not found', code: 'not_found' }), E.notFound],
      [errorFrom(403, { error: 'No access: posts.edit', code: 'forbidden' }), E.forbidden],
      [errorFrom(401, { error: 'Authentication required', code: 'unauthorized' }), E.signedOut],
      [errorFrom(409, { error: 'Circle already exists', code: 'conflict' }), E.conflict],
      [errorFrom(400, { error: 'File too large', code: 'too_large' }), E.tooLarge],
      [errorFrom(400, { error: 'Invalid or missing: name', code: 'validation' }), E.invalid],
      [errorFrom(502, { error: 'Brreg lookup failed', code: 'upstream' }), E.upstream],
      [errorFrom(500, { error: 'Internal server error', code: 'internal' }), E.server]
    ];
    for (const [error, text] of cases) expect(errorText(error)).toBe(text);
  });

  it('goes by the status when there is no code', () => {
    expect(errorText(errorFrom(429, { error: 'Too many requests' }))).toBe(E.rateLimited);
    expect(errorText(errorFrom(413, undefined))).toBe(E.tooLarge);
    expect(errorText(errorFrom(503, undefined))).toBe(E.server);
    expect(errorText(new ApiError(418, 'teapot'))).toBe(E.unknown);
  });

  it('says something general for anything else', () => {
    // what schema.parse throws on an answer that does not fit the contract
    expect(errorText(thrown(() => ApiErrorBody.parse({})))).toBe(E.unknown);
    expect(errorText(new DOMException('could not be cloned', 'DataCloneError'))).toBe(E.unknown);
    expect(errorText('Something went wrong')).toBe(E.unknown);
  });

  it('shows a text the app wrote for the user as it is', () => {
    expect(errorText(new ShownError('Skriv en dato'))).toBe('Skriv en dato');
  });

  it('puts the raw error in the console once', () => {
    const error = errorFrom(500, { error: 'Internal server error', code: 'internal' });
    errorText(error);
    errorText(error);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[error]', error);
  });
});

describe('fieldText', () => {
  it('turns zod’s and v1’s words into ours', () => {
    expect(fieldText('Invalid input: expected string, received undefined')).toBe(E.field.required);
    expect(fieldText('Too small: expected string to have >=1 characters')).toBe(E.field.required);
    expect(fieldText('email is required')).toBe(E.field.required);
    expect(fieldText('Invalid email address')).toBe(E.field.email);
    expect(fieldText('Too big: expected string to have <=255 characters')).toBe(E.field.tooLong);
    expect(fieldText('Not a two-letter country code: XYZ')).toBe(E.field.invalid);
  });

  it('keeps which input each field error is about', () => {
    const error = errorFrom(400, {
      error: 'Invalid or missing: first_name, email',
      code: 'validation',
      fields: {
        first_name: 'Too small: expected string to have >=1 characters',
        email: 'Invalid email address'
      }
    });
    expect(fieldErrors(error)).toEqual({ first_name: E.field.required, email: E.field.email });
  });
});
