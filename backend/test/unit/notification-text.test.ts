// The sentences e-mail and push use: services/notification-text.js.
import { describe, expect, it } from 'vitest';
import { birthdayAge, birthdayText } from '../../src/services/notification-text.js';

describe('birthdayText', () => {
  it('says the age when the body has one ("uuid|age")', () => {
    const n = { title: 'Veronica Nordby', body: 'u1|35' };
    expect(birthdayAge(n)).toBe(35);
    expect(birthdayText(n)).toBe('Veronica Nordby fyller 35 i dag');
  });

  it('keeps the old sentence without an age (older notifications, no birth year)', () => {
    expect(birthdayAge({ title: 'Ola', body: 'u1' })).toBeNull();
    expect(birthdayText({ title: 'Ola', body: 'u1' })).toBe('Ola har bursdag i dag');
    expect(birthdayText({ title: 'Ola', body: null })).toBe('Ola har bursdag i dag');
  });
});
