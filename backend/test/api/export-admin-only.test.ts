// The export (data and full backup) is for admins only, whatever the matrix once said: no role
// can be given 'export', a grant stored before is ignored, and the security log (audit_log)
// is not in the backup (docs/security-access.md «Roles and permissions»).
import request from 'supertest';
import AdmZip from 'adm-zip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Me } from '../../../shared/contracts/src/index.ts';
import { BACKUP_TABLES, LEFT_OUT } from '../../src/domain/export/tables.ts';
import { app, as, createFamily, db, type Family, type Member } from './helpers.ts';

let family: Family;
let admin: Member;
let member: Member;

beforeAll(async () => {
  family = await createFamily(['Mor', 'Far']);
  [admin, member] = family.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

describe('export', () => {
  it('cannot be given to a role', async () => {
    const res = await as(admin).put('/api/auth/permissions').send({ role: 'member', action: 'export', scope: 'all' });
    expect(res.status).toBe(400);
    expect(await db('household_permissions').where({ tenant_id: family.tenantId, action: 'export' })).toHaveLength(0);
  });

  it('is refused to a member with a grant stored before (403), and still open to the admin', async () => {
    await db('household_permissions').insert({
      tenant_id: family.tenantId,
      role: 'member',
      action: 'export',
      scope: 'all',
      updated_by: admin.id
    });
    const me = Me.parse((await as(member).get('/api/auth/me').expect(200)).body);
    expect(me.permissions.export).toBe('none');
    await as(member).get('/api/export/data').expect(403);
    await as(member).post('/api/export/full').send({}).expect(403);
    await as(member).get('/api/export/encryption').expect(403);

    const res = await request(app)
      .get('/api/export/data?skip_encryption=true')
      .set('Authorization', `Bearer ${admin.token}`)
      .responseType('blob')
      .expect(200);
    const names = new AdmZip(res.body as Buffer).getEntries().map((e) => e.entryName);
    expect(names).not.toContain('tables/audit_log.json');
  });

  it('leaves the security log out of the backup, with the reason', () => {
    expect(Object.keys(BACKUP_TABLES)).not.toContain('audit_log');
    expect(LEFT_OUT.audit_log).toBeTruthy();
  });
});
