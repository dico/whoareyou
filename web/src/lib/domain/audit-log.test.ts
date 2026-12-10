import { describe, expect, it } from 'vitest';
import type { AuditEntry } from '#contracts';
import { areaKey, groupEntries, verbKey } from './audit-log.ts';

const entry = (id: number, at: string, over: Partial<AuditEntry> = {}): AuditEntry => ({
  id,
  at,
  action: 'activity.write',
  kind: 'activity',
  tone: 'none',
  user: { uuid: 'u-kari', name: 'Kari', email: null },
  household: 'Nordby',
  ip: '192.168.1.20',
  place: { local: true, country: null },
  device: 'Chrome 131 on Windows 10',
  token: null,
  details: { method: 'PUT', path: '/api/contacts/:id', status: 200 },
  ...over
});

describe('the log', () => {
  it('names the area and the verb of a write', () => {
    expect(areaKey('/api/contacts/:id/fields')).toBe('system.log.areas.contacts');
    expect(areaKey('/api/companies/:id')).toBe('system.log.areas.groups');
    expect(areaKey('/api/something-new')).toBeNull();
    expect(verbKey('DELETE')).toBe('system.log.verbs.delete');
    expect(verbKey('PATCH')).toBe('system.log.verbs.change');
    expect(verbKey('POST')).toBe('system.log.verbs.add');
  });

  it('folds the same change by the same person, close in time, into one row', () => {
    const groups = groupEntries([
      entry(5, '2026-12-10T12:10:00Z'),
      entry(4, '2026-12-10T12:05:00Z'),
      entry(3, '2026-12-10T12:01:00Z'),
      entry(2, '2026-12-10T11:00:00Z'),
      entry(1, '2026-12-10T10:59:00Z', { user: { uuid: 'u-ola', name: 'Ola', email: null } })
    ]);
    expect(groups.map((g) => [g.entry.id, g.count])).toEqual([
      [5, 3],
      [2, 1],
      [1, 1]
    ]);
    expect(groups[0].firstAt).toBe('2026-12-10T12:01:00Z');
  });
});
