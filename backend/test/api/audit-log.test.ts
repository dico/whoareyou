// Systemadministrasjon → Logg: what people write and are refused is logged with address and
// device (http/activity-log.ts), and the log shows it to system admins with countries, what
// is worth a look, and never a session's secrets (domain/auth/audit-log.ts).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLog } from '../../../shared/contracts/src/index.ts';
import { loadGeoDb, unloadGeoDb } from '../../src/platform/geoip.ts';
import { writeGeoFixture } from '../geo-fixture.ts';
import { as, createFamily, db, settle, type Member } from './helpers.ts';

let ola: Member, kari: Member;
/** In the US, in the test country database (test/geo-fixture.ts). */
const FAR = '203.0.113.77';

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  await db('users').where({ id: ola.id }).update({ is_system_admin: true });
  await loadGeoDb(writeGeoFixture());
});

afterAll(() => unloadGeoDb());

const kariUuid = async () => (await db('users').where({ id: kari.id }).first('uuid')).uuid as string;

async function logOf(query: string): Promise<AuditLog> {
  const res = await as(ola).get(`/api/system/audit?${query}`).expect(200);
  return AuditLog.parse(res.body);
}

describe('the audit log', () => {
  it('logs what someone writes, by the path’s shape, and shows it with who did it', async () => {
    await as(kari).post('/api/labels').send({ name: 'Logg-test', color: '#34C759' }).expect(201);
    await settle(200);
    const log = await logOf(`user=${await kariUuid()}&kind=activity`);
    expect(log.entries[0]).toMatchObject({
      action: 'activity.write',
      kind: 'activity',
      user: { name: expect.stringContaining('Kari') },
      details: { method: 'POST', path: '/api/labels', status: 201 }
    });
  });

  it('is only for system admins, and a refusal is logged as worth a look', async () => {
    await as(kari).get('/api/system/audit').expect(403);
    await settle(200);
    const log = await logOf(`user=${await kariUuid()}&problems=1`);
    expect(log.entries[0]).toMatchObject({
      action: 'request.denied',
      tone: 'bad',
      details: { method: 'GET', path: '/api/system/audit' }
    });
    // The summary is the whole installation's top five, so in a full run other files' refusals
    // may outnumber Kari's: check that refusals are flagged, not that hers make the cut.
    expect(log.summary?.flags).toContainEqual(expect.objectContaining({ kind: 'denied' }));
  });

  it('marks a sign-in from abroad and repeated failures from one address, and never shows a session’s token', async () => {
    const rows = [
      ...Array.from({ length: 5 }, () => ({
        action: 'login.fail',
        ip_address: FAR,
        details: JSON.stringify({ email: 'kari@example.test', reason: 'bad_password' })
      })),
      { action: 'login.success', user_id: kari.id, ip_address: FAR, details: JSON.stringify({ method: 'password' }) },
      {
        action: 'session.refresh_reuse',
        user_id: kari.id,
        ip_address: FAR,
        details: JSON.stringify({ session: 's-1', token: 'secret-refresh-token' })
      }
    ];
    await db('audit_log').insert(
      rows.map((r) => ({ tenant_id: null, user_id: null, user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36', ...r }))
    );

    const log = await logOf(`ip=${FAR}&kind=signin`);
    const success = log.entries.find((e) => e.action === 'login.success');
    expect(success).toMatchObject({ tone: 'warn', place: { local: false, country: 'US' } });
    expect(success?.device).toContain('Chrome');
    const reuse = log.entries.find((e) => e.action === 'session.refresh_reuse');
    expect(reuse?.tone).toBe('bad');
    expect(JSON.stringify(reuse)).not.toContain('secret-refresh-token');
    expect(log.entries.filter((e) => e.action === 'login.fail')[0]?.details).toMatchObject({
      email: 'kari@example.test',
      reason: 'bad_password'
    });

    const flags = log.summary?.flags ?? [];
    expect(flags).toContainEqual(expect.objectContaining({ kind: 'failed_logins', ip: FAR, country: 'US' }));
    expect(flags).toContainEqual(expect.objectContaining({ kind: 'foreign', ip: FAR, country: 'US' }));
    expect(flags).toContainEqual(expect.objectContaining({ kind: 'refresh_reuse' }));
  });

  it('pages with `before`, and leaves the summary to the first page', async () => {
    const first = await logOf('');
    if (!first.next) return;
    const second = await logOf(`before=${first.next}`);
    expect(second.summary).toBeNull();
    expect(second.entries[0]!.id).toBeLessThan(first.entries.at(-1)!.id + 1);
  });
});
