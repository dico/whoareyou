import { describe, expect, it } from 'vitest';
import type { SignedIn } from '#contracts';
import { afterPassword, cleanCode, isSignedIn } from './signin.ts';

const signedIn: SignedIn = {
  token: 't',
  refreshToken: 'r',
  must_change_password: false,
  user: {
    uuid: 'u1',
    email: 'kari@example.com',
    first_name: 'Kari',
    last_name: 'Nordby',
    role: 'admin',
    is_system_admin: false
  }
};

describe('afterPassword', () => {
  it('is signed in, or asks for the next step', () => {
    expect(isSignedIn(afterPassword(signedIn))).toBe(true);
    expect(afterPassword({ requires_2fa: true, challengeToken: 'c' })).toEqual({
      kind: 'appCode',
      challenge: 'c'
    });
    expect(
      afterPassword({
        requires_email_code: true,
        challengeToken: 'c',
        email_hint: 'k***@example.com'
      })
    ).toEqual({ kind: 'emailCode', challenge: 'c', hint: 'k***@example.com' });
    expect(afterPassword({ requires_2fa_setup: true, challengeToken: 'c' })).toEqual({
      kind: 'setup'
    });
  });
});

describe('cleanCode', () => {
  it('drops the spaces people type or paste', () => {
    expect(cleanCode(' 123 456 ')).toBe('123456');
    expect(cleanCode('a1b2c3d4')).toBe('a1b2c3d4');
  });
});
