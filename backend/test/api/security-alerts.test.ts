// Security alerts (checklist S-08, S-12; docs/security-auth.md «Security alerts»): each kind
// reaches the right admins in the app and by e-mail, at most once an hour per kind and target,
// with no secret in the words, and Pulse sees which kinds fired.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/email.js', async (original) => ({
  ...(await original<typeof import('../../src/services/email.js')>()),
  sendEmail: vi.fn(async () => true)
}));

import {
  alertManyReads,
  LIMITS,
  noteFailedLogin,
  raiseSecurityAlert,
  resetFailedLoginCounts,
  resetSecurityAlertMemory,
  securityChecks
} from '../../src/domain/notifications/security-alerts.ts';
import { loadGeoDb, unloadGeoDb } from '../../src/platform/geoip.ts';
import { sendEmail } from '../../src/services/email.js';
import { auditSettled, logAudit } from '../../src/utils/audit.js';
import { writeGeoFixture } from '../geo-fixture.ts';
import { as, createFamily, db, notificationsFor, type Member } from './helpers.ts';

const mail = vi.mocked(sendEmail);
let tenantId: number;
let ola: Member, kari: Member, per: Member;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari', 'Per']);
  tenantId = family.tenantId;
  [ola, kari, per] = family.members as [Member, Member, Member];
  await db('users').where({ id: per.id }).update({ is_system_admin: true });
  await loadGeoDb(writeGeoFixture());
});

afterAll(async () => {
  unloadGeoDb();
  await db('users').where({ id: per.id }).update({ is_system_admin: false });
  await db.destroy();
});

beforeEach(async () => {
  await db('notifications').where({ tenant_id: tenantId }).del();
  mail.mockClear();
});

const security = async (m: Member) => notificationsFor(m, 'security');
const mailTo = async (m: Member) => {
  const email = (await db('users').where({ id: m.id }).first('email')).email as string;
  const calls = mail.mock.calls as unknown as [{ to: string; text: string }][];
  return calls.map(([msg]) => msg).filter((msg) => msg.to === email);
};

describe('security alerts', () => {
  it('tells the household’s admin about a new AI key, once an hour, without the key', async () => {
    const made = await as(ola).post('/api/api-tokens').send({ name: 'Agent', scope: 'read', hours: 1 }).expect(201);
    await auditSettled();
    // Ola is the only admin: told about his own key (a stolen account reaches its owner)
    const [n] = await security(ola);
    expect(n).toMatchObject({ title: 'api_token', link: '/settings/household/security' });
    expect(JSON.parse(n!.body as string)).toMatchObject({ name: 'Agent', who: expect.stringContaining('Ola') });
    const mails = await mailTo(ola);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain('Agent');
    expect(mails[0]!.text).not.toContain(made.body.token as string);
    expect(mails[0]!.text).not.toMatch(/https?:/);
    expect(await security(kari)).toEqual([]);

    // A second key within the hour: no second alert
    await as(ola).post('/api/api-tokens').send({ name: 'Agent 2', scope: 'read', hours: 1 }).expect(201);
    await auditSettled();
    expect(await security(ola)).toHaveLength(1);
  });

  it('tells the admin when someone downloads everything', async () => {
    await logAudit({ tenantId, userId: kari.id, action: 'export.download', details: { type: 'full', encrypted: false } });
    await auditSettled();
    const [n] = await security(ola);
    expect(n).toMatchObject({ title: 'large_export' });
    expect(JSON.parse(n!.body as string)).toMatchObject({ full: 1 });
    expect(await security(kari)).toEqual([]);
  });

  it('tells about a sign-in from a new country, and not from a known one or the local network', async () => {
    // Kari has signed in from Norway before (written straight in: no alert for the history)
    await db('audit_log').insert({ action: 'login.success', user_id: kari.id, tenant_id: tenantId, ip_address: '81.1.2.3' });
    await logAudit({ tenantId, userId: kari.id, action: 'login.success', ip: '81.4.5.6' });
    await auditSettled();
    expect(await security(ola)).toEqual([]);

    await logAudit({ tenantId, userId: kari.id, action: 'login.success', ip: '198.51.100.5' });
    await auditSettled();
    const [n] = await security(ola);
    expect(JSON.parse(n!.body as string)).toMatchObject({ country: 'SE', ip: '198.51.100.5' });
    // Kari is told too, with a link to her own Sikkerhet page
    expect(await security(kari)).toEqual([expect.objectContaining({ title: 'new_country', link: '/settings/security' })]);

    // Sweden is known now, and the local network never counts
    await logAudit({ tenantId, userId: kari.id, action: 'login.success', ip: '198.51.100.6' });
    await logAudit({ tenantId, userId: kari.id, action: 'login.success', ip: '192.168.1.20' });
    await auditSettled();
    expect(await security(ola)).toHaveLength(1);
  });

  it('is quiet about the home country after sign-ins on the local network', async () => {
    await db('audit_log').insert({ action: 'login.success', user_id: per.id, tenant_id: tenantId, ip_address: '10.0.0.5' });
    // No country whitelist: the home country is Norway
    await logAudit({ tenantId, userId: per.id, action: 'login.success', ip: '81.9.9.9' });
    await auditSettled();
    expect(await security(ola)).toEqual([]);
  });

  it('tells after ten failed sign-ins against one account, once', async () => {
    resetFailedLoginCounts();
    const email = 'kari-alert@test.local';
    const now = new Date();
    for (let i = 0; i < LIMITS.failedPerAccount + 3; i++) {
      await noteFailedLogin({ email, userId: kari.id, tenantId, ip: `10.20.0.${i + 1}` }, now);
    }
    const alerts = await security(ola);
    expect(alerts).toEqual([expect.objectContaining({ title: 'failed_logins' })]);
    expect(JSON.parse(alerts[0]!.body as string)).toMatchObject({ count: LIMITS.failedPerAccount });
    expect(await security(kari)).toHaveLength(1);
  });

  it('tells the system admins after many failed sign-ins from one address, once', async () => {
    resetFailedLoginCounts();
    const now = new Date();
    for (let i = 0; i < LIMITS.failedPerIp + 5; i++) {
      await noteFailedLogin({ email: `nobody-${i}@test.local`, userId: null, tenantId: null, ip: '198.51.100.99' }, now);
    }
    const alerts = (await security(per)).filter((n) => n.title === 'failed_logins_ip');
    expect(alerts).toHaveLength(1);
    expect(JSON.parse(alerts[0]!.body as string)).toEqual({ ip: '198.51.100.99', count: LIMITS.failedPerIp });
    expect(await security(ola)).toEqual([]);
  });

  it('tells about an account or an AI key that reads unusually much (the access log), once', async () => {
    const made = await as(ola).post('/api/api-tokens').send({ name: 'Travel', scope: 'read', hours: 1 }).expect(201);
    const token = (await db('api_tokens').where({ uuid: made.body.uuid }).first('id')).id as number;
    await auditSettled();
    await db('notifications').where({ tenant_id: tenantId }).del();
    const at = new Date();
    const reads = (n: number, who: { user_id: number; api_token_id?: number }, extra: object = {}) =>
      Array.from({ length: n }, () => ({
        created_at: at,
        tenant_id: tenantId,
        method: 'GET',
        route: '/api/contacts',
        status: 200,
        row_count: 20,
        ...who,
        ...extra
      }));
    const rows = [
      // The key: over the limit. Its calls count for the key, not again for Ola's account
      ...reads(LIMITS.readsPerHour + 1, { user_id: ola.id, api_token_id: token }),
      // Kari: over the limit with reads; writes and refused calls don't count
      ...reads(LIMITS.readsPerHour + 1, { user_id: kari.id }),
      ...reads(50, { user_id: kari.id }, { method: 'POST' }),
      ...reads(50, { user_id: kari.id }, { status: 404 }),
      // Per: exactly at the limit, which is allowed
      ...reads(LIMITS.readsPerHour, { user_id: per.id })
    ];
    for (let i = 0; i < rows.length; i += 500) await db('access_log').insert(rows.slice(i, i + 500));
    try {
      expect(await alertManyReads()).toBe(2);
      expect(await alertManyReads()).toBe(0);
      const alerts = (await security(ola)).map((n) => JSON.parse(n.body as string) as Record<string, unknown>);
      expect(alerts).toHaveLength(2);
      expect(alerts).toEqual(
        expect.arrayContaining([
          { who: 'Travel', by: 'token', count: LIMITS.readsPerHour + 1 },
          { who: expect.stringContaining('Kari'), by: 'account', count: LIMITS.readsPerHour + 1 }
        ])
      );
      // Kari is told about her own account, on her own Sikkerhet page; Per (not an admin) hears nothing
      expect(await security(kari)).toEqual([expect.objectContaining({ title: 'many_reads', link: '/settings/security' })]);
      expect((await security(per)).filter((n) => n.title === 'many_reads')).toEqual([]);
      expect((await mailTo(kari))[0]!.text).toMatch(new RegExp(`Kari .*${LIMITS.readsPerHour + 1} (oppslag|requests)`));
    } finally {
      await db('access_log').whereIn('user_id', [ola.id, kari.id, per.id]).del();
    }
  });

  it('sends again after an hour', async () => {
    const alert = { kind: 'permissions', target: 'roles-test', tenantId, params: { who: 'Ola' } } as const;
    const t0 = new Date();
    expect(await raiseSecurityAlert(alert, t0)).toBe(true);
    expect(await raiseSecurityAlert(alert, new Date(t0.getTime() + 30 * 60_000))).toBe(false);
    // After a restart (memory gone) the table still holds it back
    resetSecurityAlertMemory();
    expect(await raiseSecurityAlert(alert, new Date(t0.getTime() + 59 * 60_000))).toBe(false);
    expect(await raiseSecurityAlert(alert, new Date(t0.getTime() + 61 * 60_000))).toBe(true);
    expect(await security(ola)).toHaveLength(2);
  });

  it('shows Pulse which kinds fired, with no names', async () => {
    const checks = await securityChecks();
    const fired = checks.filter((c) => !c.ok);
    expect(fired.map((c) => c.key)).toEqual(expect.arrayContaining(['security.new_country', 'security.failed_logins']));
    for (const c of fired) expect(JSON.stringify(c)).not.toMatch(/Kari|Ola|198\.51/);
  });

  it('tells the other admins when a member becomes admin, and the system admins when the lists change', async () => {
    await as(ola).put(`/api/auth/members/${kari.uuid}`).send({ role: 'admin' }).expect(200);
    await auditSettled();
    // Ola made the change and Kari is now an admin too: Kari is told, Ola is not
    expect(await security(kari)).toEqual([expect.objectContaining({ title: 'new_admin' })]);
    expect(await security(ola)).toEqual([]);

    // Other test files change the lists too: start this one's hour afresh
    await db('security_alerts').where({ kind: 'access_lists' }).del();
    resetSecurityAlertMemory();
    await logAudit({ userId: ola.id, action: 'system.access.update', details: {} });
    await auditSettled();
    expect((await security(per)).map((n) => n.title)).toContain('access_lists');
  });
});
