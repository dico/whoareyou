import { describe, expect, it } from 'vitest';
import type { MemberAccount } from '#contracts';
import {
  canToggleLogin,
  lifetimeDays,
  memberState,
  sortMembers,
  tokenFromHash
} from './household.ts';

const base: MemberAccount = {
  uuid: 'u1',
  email: 'kari@example.com',
  first_name: 'Kari',
  last_name: 'Nordmann',
  role: 'member',
  is_active: true,
  is_system_admin: false,
  totp_enabled: false,
  last_login_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  managed_here: true,
  linked_contact_uuid: null,
  linked_contact_first_name: null,
  linked_contact_last_name: null,
  avatar: null,
  invitation: null
};

describe('memberState', () => {
  it('says invited, expired or withdrawn before anything else', () => {
    const invitation = { status: 'pending' as const, expires_at: null, sent_at: null };
    expect(memberState({ ...base, is_active: false, invitation })).toBe('invited');
    expect(memberState({ ...base, invitation: { ...invitation, status: 'expired' } })).toBe(
      'expired'
    );
    expect(memberState({ ...base, invitation: { ...invitation, status: 'revoked' } })).toBe(
      'revoked'
    );
  });

  it('tells members without login from those who cannot sign in', () => {
    expect(memberState({ ...base, email: null, is_active: false })).toBe('noLogin');
    expect(memberState({ ...base, is_active: false })).toBe('inactive');
    expect(memberState(base)).toBe('active');
  });
});

describe('canToggleLogin', () => {
  it('only at home, with an e-mail, not invited and not yourself', () => {
    expect(canToggleLogin(base, 'me')).toBe(true);
    expect(canToggleLogin(base, 'u1')).toBe(false);
    expect(canToggleLogin({ ...base, managed_here: false }, 'me')).toBe(false);
    expect(canToggleLogin({ ...base, email: null }, 'me')).toBe(false);
    const invitation = { status: 'pending' as const, expires_at: null, sent_at: null };
    expect(canToggleLogin({ ...base, invitation }, 'me')).toBe(false);
  });
});

describe('invitations', () => {
  it('lasts 7 or 30 days, or until it is used', () => {
    expect(lifetimeDays('7')).toBe(7);
    expect(lifetimeDays('30')).toBe(30);
    expect(lifetimeDays('never')).toBeNull();
  });

  it('reads the token after #', () => {
    expect(tokenFromHash('#abc-DEF_1')).toBe('abc-DEF_1');
    expect(tokenFromHash('')).toBe('');
  });
});

describe('sortMembers', () => {
  it('puts admins first, then by first name', () => {
    const list = sortMembers([
      { ...base, uuid: 'a', first_name: 'Åse' },
      { ...base, uuid: 'b', first_name: 'Ola', role: 'admin' },
      { ...base, uuid: 'c', first_name: 'Emma' }
    ]);
    expect(list.map((m) => m.first_name)).toEqual(['Ola', 'Emma', 'Åse']);
  });
});
