import { describe, expect, it } from 'vitest';
import { ADMIN_PERMISSIONS, DEFAULT_PERMISSIONS, type Permissions } from '#contracts';
import {
  SENSITIVE_FOREVER_MINUTES,
  sectionsFor,
  sensitiveIsForever,
  sensitiveMinutes,
  sensitiveModeOn
} from './settings.ts';

describe('sectionsFor', () => {
  const member = { role: 'member' as const };
  const admin = { role: 'admin' as const };
  const paths = (
    user: { role: 'admin' | 'member' | 'limited'; is_system_admin?: boolean } | undefined,
    p?: Permissions
  ) => sectionsFor(user, p).map((s) => s.path);

  it('shows AI access and the household to admins only, never to a system admin who is not one', () => {
    expect(paths(member, DEFAULT_PERMISSIONS.member)).not.toContain('/settings/ai-access');
    expect(paths(member, DEFAULT_PERMISSIONS.member)).not.toContain('/settings/household');
    expect(paths(admin, ADMIN_PERMISSIONS)).toEqual(
      expect.arrayContaining(['/settings/ai-access', '/settings/household'])
    );
    // Households are watertight: being a system admin gives nothing in the household
    expect(paths({ ...member, is_system_admin: true })).not.toContain('/settings/ai-access');
    expect(paths(undefined)).toEqual([
      '/profile',
      '/settings/notifications',
      '/settings/security',
      '/settings/signage',
      '/settings/extension'
    ]);
  });

  it('shows circles, labels, the bin and export to whoever the role lets', () => {
    expect(paths(admin, ADMIN_PERMISSIONS)).toEqual(
      expect.arrayContaining([
        '/settings/circles',
        '/settings/labels',
        '/settings/trash',
        '/settings/cleanup',
        '/settings/export'
      ])
    );
    // A member has labels by default, but not circles, the bin or export
    expect(paths(member, DEFAULT_PERMISSIONS.member)).toContain('/settings/labels');
    for (const path of [
      '/settings/circles',
      '/settings/trash',
      '/settings/cleanup',
      '/settings/export'
    ] as const) {
      expect(paths(member, DEFAULT_PERMISSIONS.member)).not.toContain(path);
    }
    expect(paths(member, { ...DEFAULT_PERMISSIONS.member, export: 'all', cleanup: 'all' })).toEqual(
      expect.arrayContaining(['/settings/export', '/settings/trash', '/settings/cleanup'])
    );
    expect(paths({ role: 'limited' }, DEFAULT_PERMISSIONS.limited)).not.toContain(
      '/settings/labels'
    );
  });
});

describe('system administration', () => {
  it('is for system admins only, whatever their role in the household', () => {
    const paths = (user: Parameters<typeof sectionsFor>[0]) =>
      sectionsFor(user, ADMIN_PERMISSIONS).map((s) => s.path);
    expect(paths({ role: 'admin' })).not.toContain('/settings/system');
    expect(paths({ role: 'admin', is_system_admin: false })).not.toContain('/settings/system');
    expect(paths({ role: 'member', is_system_admin: true })).toContain('/settings/system');
    expect(paths(undefined)).not.toContain('/settings/system');
  });
});

describe('sensitive mode', () => {
  it('counts minutes to the chosen end', () => {
    const now = new Date(2026, 11, 5, 22, 30);
    expect(sensitiveMinutes('midnight', now)).toBe(90);
    expect(sensitiveMinutes('240', now)).toBe(240);
    expect(sensitiveMinutes('10080', now)).toBe(10080);
    expect(sensitiveMinutes('forever', now)).toBe(SENSITIVE_FOREVER_MINUTES);
  });

  it('shows anything past five years as «until I turn it off»', () => {
    const now = Date.UTC(2026, 11, 5);
    expect(sensitiveIsForever('2076-12-05T00:00:00.000Z', now)).toBe(true);
    expect(sensitiveIsForever('2026-12-06T00:00:00.000Z', now)).toBe(false);
    expect(sensitiveIsForever(null, now)).toBe(false);
  });

  it('is on only while switched on and the end is ahead', () => {
    const now = Date.UTC(2026, 11, 5);
    const until = (iso: string | null, on = true) => ({ show_sensitive: on, sensitive_until: iso });
    expect(sensitiveModeOn(until('2026-12-06T00:00:00.000Z'), now)).toBe(true);
    expect(sensitiveModeOn(until('2026-12-04T00:00:00.000Z'), now)).toBe(false);
    expect(sensitiveModeOn(until('2026-12-06T00:00:00.000Z', false), now)).toBe(false);
    expect(sensitiveModeOn(until(null), now)).toBe(false);
    expect(sensitiveModeOn(undefined, now)).toBe(false);
  });
});
