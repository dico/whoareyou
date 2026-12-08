import { describe, expect, it } from 'vitest';
import {
  SENSITIVE_FOREVER_MINUTES,
  sectionsFor,
  sensitiveIsForever,
  sensitiveMinutes
} from './settings.ts';

describe('sectionsFor', () => {
  it('shows AI access, circles, labels and export to admins only', () => {
    const member = { role: 'member' as const, is_system_admin: false };
    const admin = { role: 'admin' as const, is_system_admin: false };
    expect(sectionsFor(member).map((s) => s.path)).not.toContain('/settings/ai-access');
    expect(sectionsFor(admin).map((s) => s.path)).toEqual(
      expect.arrayContaining([
        '/settings/ai-access',
        '/settings/circles',
        '/settings/labels',
        '/settings/export'
      ])
    );
    expect(sectionsFor(member).map((s) => s.path)).not.toContain('/settings/circles');
    expect(sectionsFor(member).map((s) => s.path)).not.toContain('/settings/export');
    expect(sectionsFor({ ...member, is_system_admin: true }).map((s) => s.path)).toContain(
      '/settings/ai-access'
    );
    expect(sectionsFor(undefined).map((s) => s.path)).toEqual([
      '/profile',
      '/settings/notifications',
      '/settings/security',
      '/settings/signage'
    ]);
  });

  it('shows the household, the bin and clean-up to admins only', () => {
    const member = { role: 'member' as const, is_system_admin: false };
    const admin = { role: 'admin' as const, is_system_admin: false };
    const paths = (user: typeof member | typeof admin) => sectionsFor(user).map((s) => s.path);
    expect(paths(member)).not.toContain('/settings/household');
    expect(paths(member)).not.toContain('/settings/trash');
    expect(paths(member)).not.toContain('/settings/cleanup');
    expect(paths(admin)).toEqual(
      expect.arrayContaining(['/settings/household', '/settings/trash', '/settings/cleanup'])
    );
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
});
