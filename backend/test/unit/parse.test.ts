import { describe, expect, it } from 'vitest';
import { ContactInput, RelationshipInput } from '../../src/contracts.ts';
import { parse } from '../../src/http/parse.ts';
import { ValidationError } from '../../src/platform/errors.ts';

describe('parse', () => {
  it('returns clean input: trimmed, empty text as null, numbers from text', () => {
    expect(parse(ContactInput, { first_name: ' Ella ', last_name: '', birth_day: '2', is_sensitive: '1' })).toEqual({
      first_name: 'Ella',
      last_name: null,
      birth_day: 2,
      is_sensitive: true
    });
  });

  it('throws a ValidationError naming every bad field, also in the message v1 shows', () => {
    let error: unknown;
    try {
      parse(ContactInput, { birth_month: 13 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ValidationError);
    const body = (error as ValidationError).toBody();
    expect(body.code).toBe('validation');
    expect(Object.keys(body.fields ?? {})).toEqual(['first_name', 'birth_month']);
    expect(body.error).toBe('Invalid or missing: first_name, birth_month');
  });

  it('treats a missing body as empty', () => {
    expect(() => parse(RelationshipInput, undefined)).toThrow(ValidationError);
  });
});
