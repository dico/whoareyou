// An admin of a household changes the sign-in (password, e-mail, two-factor, login on or
// off) of the members at home there. That must not hand them an account that opens more
// than they have: a system admin, or an admin of another household.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member, kari: Member;
let persHome: number;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  const other = await createFamily(['Per']);
  persHome = other.tenantId;
  // The first account in the test database is a system admin; Ola is a household admin only.
  await db('users').where({ id: ola.id }).update({ is_system_admin: false });
});

afterAll(async () => {
  await db.destroy();
});

let addressSeq = 0;
const editMember = (by: Member, uuid: string, body: object) => {
  addressSeq += 1;
  return as(by)
    .put(`/api/auth/members/${uuid}`)
    .set('X-Forwarded-For', `10.77.${Math.floor(addressSeq / 200)}.${(addressSeq % 200) + 1}`)
    .send(body);
};
const hashOf = async (m: Member) => ((await db('users').where({ id: m.id }).first('password_hash')) as { password_hash: string }).password_hash;

describe('a system admin at home in the household', () => {
  beforeAll(async () => {
    await db('users').where({ id: kari.id }).update({ is_system_admin: true });
  });
  afterAll(async () => {
    await db('users').where({ id: kari.id }).update({ is_system_admin: false });
  });

  it('keeps their password, e-mail, two-factor and login from a household admin', async () => {
    const before = await hashOf(kari);
    for (const body of [
      { password: 'ny-passord-12345' },
      { email: `taken-over-${Date.now()}@test.local` },
      { reset_2fa: true, admin_password: 'test-passord-123' },
      { is_active: false }
    ]) {
      const res = await editMember(ola, kari.uuid, body);
      expect(res.status, JSON.stringify(body)).toBe(403);
    }
    const after = (await db('users').where({ id: kari.id }).first('password_hash', 'is_active', 'email')) as {
      password_hash: string;
      is_active: number;
      email: string;
    };
    expect(after.password_hash).toBe(before);
    expect(Boolean(after.is_active)).toBe(true);
    expect(after.email).not.toMatch(/^taken-over/);
  });

  it('still lets the household admin change their name, and the unchanged e-mail a form sends', async () => {
    const email = ((await db('users').where({ id: kari.id }).first('email')) as { email: string }).email;
    const res = await editMember(ola, kari.uuid, { first_name: 'Kari', email, is_active: true });
    expect(res.status).toBe(200);
  });

  it('lets another system admin change it', async () => {
    await db('users').where({ id: ola.id }).update({ is_system_admin: true });
    try {
      const res = await editMember(ola, kari.uuid, { password: 'ny-passord-12345' });
      expect(res.status).toBe(200);
    } finally {
      await db('users').where({ id: ola.id }).update({ is_system_admin: false });
    }
  });
});

describe('an admin of another household', () => {
  beforeAll(async () => {
    await db('tenant_members').insert({ user_id: kari.id, tenant_id: persHome, role: 'admin' });
  });
  afterAll(async () => {
    await db('tenant_members').where({ user_id: kari.id, tenant_id: persHome }).delete();
    await db('tenant_members').where({ user_id: ola.id, tenant_id: persHome }).delete();
  });

  it('keeps their sign-in from an admin who is not admin there', async () => {
    const before = await hashOf(kari);
    expect((await editMember(ola, kari.uuid, { password: 'ny-passord-67890' })).status).toBe(403);
    expect((await editMember(ola, kari.uuid, { is_active: false })).status).toBe(403);
    expect(await hashOf(kari)).toBe(before);
    // Only a member there: no more than the admin has
    await db('tenant_members').where({ user_id: kari.id, tenant_id: persHome }).update({ role: 'member' });
    try {
      expect((await editMember(ola, kari.uuid, { password: 'ny-passord-67890' })).status).toBe(200);
    } finally {
      await db('tenant_members').where({ user_id: kari.id, tenant_id: persHome }).update({ role: 'admin' });
    }
  });

  it('lets an admin who is admin there too change it', async () => {
    await db('tenant_members').insert({ user_id: ola.id, tenant_id: persHome, role: 'admin' });
    const res = await editMember(ola, kari.uuid, { password: 'ny-passord-24680' });
    expect(res.status).toBe(200);
  });
});
