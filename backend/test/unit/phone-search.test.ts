// Searching for a phone number: utils/phone-search.js.
import { describe, expect, it } from 'vitest';
import { phoneDigits } from '../../src/utils/phone-search.js';

describe('phoneDigits', () => {
  it('takes the digits, without the Norwegian country code', () => {
    expect(phoneDigits('912 34 567')).toBe('91234567');
    expect(phoneDigits('+47 912 34 567')).toBe('91234567');
    expect(phoneDigits('0047 91234567')).toBe('91234567');
    expect(phoneDigits('4791234567')).toBe('91234567');
    expect(phoneDigits('(+46) 70-123 45 67')).toBe('46701234567');
    expect(phoneDigits('912')).toBe('912');
  });

  it('is not a number with letters or too few digits', () => {
    expect(phoneDigits('Mats')).toBeNull();
    expect(phoneDigits('Ola 912')).toBeNull();
    expect(phoneDigits('91')).toBeNull();
    expect(phoneDigits('')).toBeNull();
  });
});
