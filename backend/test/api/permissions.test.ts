// Roles and permissions per household (domain/auth/permissions.ts): each role × the listed
// actions, «egne» (created_by), the admins' matrix, and that households are watertight.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_PERMISSIONS,
  HouseholdPermissions,
  Me,
  type PermissionChange
} from '../../src/contracts.ts';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let addressSeq = 0;
/** Member edits share the login limit per address; each gets its own (household.test.ts). */
function freshAddress() {
  addressSeq += 1;
  return { 'X-Forwarded-For': `10.96.${Math.floor(addressSeq / 200)}.${(addressSeq % 200) + 1}` };
}

let family: Family;
let admin: Member;
let member: Member;
let limited: Member;

const setScope = (change: PermissionChange) => as(admin).put('/api/auth/permissions').send(change);

async function newContact(by: Member, first = 'Person') {
  const res = await as(by).post('/api/contacts').send({ first_name: first, last_name: 'Test' }).expect(201);
  return res.body.contact.uuid as string;
}

async function newPost(by: Member, body = 'Hei') {
  const res = await as(by).post('/api/posts').send({ body }).expect(201);
  return res.body.post.uuid as string;
}

async function newProduct(by: Member) {
  const res = await as(by).post('/api/gifts/products').send({ name: 'Lego' }).expect(201);
  return res.body.product.uuid as string;
}

async function newGroup(by: Member) {
  const res = await as(by).post('/api/companies').send({ name: 'Korps' }).expect(201);
  return res.body.company.uuid as string;
}

beforeAll(async () => {
  family = await createFamily(['Mor', 'Far', 'Ella']);
  [admin, member, limited] = family.members as [Member, Member, Member];
  await as(admin)
    .put(`/api/auth/members/${limited.uuid}`)
    .set(freshAddress())
    .send({ role: 'limited' })
    .expect(200);
});

afterAll(async () => {
  await db.destroy();
});

describe('roles', () => {
  it('shows each role its own permissions in /auth/me', async () => {
    const mine = async (m: Member) => Me.parse((await as(m).get('/api/auth/me').expect(200)).body);
    const [a, m, l] = await Promise.all([mine(admin), mine(member), mine(limited)]);
    expect(a.user.role).toBe('admin');
    expect(a.permissions).toEqual(ADMIN_PERMISSIONS);
    expect(m.user.role).toBe('member');
    expect(m.permissions).toEqual(DEFAULT_PERMISSIONS.member);
    expect(l.user.role).toBe('limited');
    expect(l.permissions).toEqual(DEFAULT_PERMISSIONS.limited);
  });

  it('lists a limited member with their role', async () => {
    const res = await as(admin).get('/api/auth/members').expect(200);
    const ella = res.body.members.find((m: { uuid: string }) => m.uuid === limited.uuid);
    expect(ella.role).toBe('limited');
  });

  it('keeps members and household settings for admins, whatever the matrix says', async () => {
    for (const m of [member, limited]) {
      await as(m).get('/api/auth/members').expect(403);
      await as(m).put('/api/auth/tenant').send({ name: 'Nytt navn' }).expect(403);
      await as(m).get('/api/auth/permissions').expect(403);
      await as(m).put('/api/auth/permissions').send({ role: 'limited', action: 'export', scope: 'all' }).expect(403);
      await as(m).put(`/api/auth/members/${admin.uuid}`).set(freshAddress()).send({ role: 'member' }).expect(403);
    }
  });

  it('does not let the only admin step down to limited', async () => {
    const res = await as(admin)
      .put(`/api/auth/members/${admin.uuid}`)
      .set(freshAddress())
      .send({ role: 'limited' })
      .expect(400);
    expect(res.body.error).toMatch(/only administrator/);
  });
});

describe('contacts', () => {
  it('lets everyone add and change people by default', async () => {
    const byAdmin = await newContact(admin, 'Bestemor');
    for (const m of [member, limited]) {
      await as(m).put(`/api/contacts/${byAdmin}`).send({ nickname: m.name }).expect(200);
      await newContact(m);
    }
  });

  it('lets a limited member delete only people they added', async () => {
    const byAdmin = await newContact(admin, 'Onkel');
    const own = await newContact(limited, 'Venn');
    const res = await as(limited).delete(`/api/contacts/${byAdmin}`).expect(403);
    expect(res.body.code).toBe('forbidden');
    await as(limited).delete(`/api/contacts/${own}`).expect(200);
    // A member deletes anyone
    await as(member).delete(`/api/contacts/${byAdmin}`).expect(200);
  });

  it('follows the matrix: editing only own, and no adding', async () => {
    const byAdmin = await newContact(admin, 'Tante');
    const own = await newContact(limited, 'Klassevenn');
    await setScope({ role: 'limited', action: 'contacts.edit', scope: 'own' }).expect(200);
    await as(limited).put(`/api/contacts/${byAdmin}`).send({ nickname: 'x' }).expect(403);
    const types = (await as(limited).get('/api/contacts/field-types/list').expect(200)).body.types as { id: number }[];
    await as(limited)
      .post(`/api/contacts/${byAdmin}/fields`)
      .send({ field_type_id: types[0]!.id, value: '12345678' })
      .expect(403);
    await as(limited).put(`/api/contacts/${own}`).send({ nickname: 'y' }).expect(200);
    // Members are not touched by the limited role's matrix
    await as(member).put(`/api/contacts/${byAdmin}`).send({ nickname: 'z' }).expect(200);

    await setScope({ role: 'limited', action: 'contacts.create', scope: 'none' }).expect(200);
    await as(limited).post('/api/contacts').send({ first_name: 'Ny', last_name: 'Test' }).expect(403);
    await as(admin).delete('/api/auth/permissions').expect(200);
    await newContact(limited);
  });

  it('marks the people a user added as theirs in the overview', async () => {
    const own = await newContact(limited, 'Egen');
    const res = await as(limited)
      .post('/api/reports/contacts')
      .send({ filters: [], columns: [] })
      .expect(200);
    const rows = res.body.rows as { uuid: string; mine: boolean }[];
    expect(rows.find((r) => r.uuid === own)?.mine).toBe(true);
    expect(rows.find((r) => r.uuid === admin.contactUuid)?.mine).toBe(false);
  });
});

describe('posts', () => {
  it('lets a limited member delete only their own posts, and members anyone’s', async () => {
    const byAdmin = await newPost(admin, 'Fra mor');
    const own = await newPost(limited, 'Fra Ella');
    await as(limited).delete(`/api/posts/${byAdmin}`).expect(403);
    await as(limited).delete(`/api/posts/${own}`).expect(200);
    await as(member).delete(`/api/posts/${byAdmin}`).expect(200);
  });

  it('marks a user’s own posts in the timeline', async () => {
    const own = await newPost(limited, 'Min');
    const other = await newPost(admin, 'Ikke min');
    const res = await as(limited).get('/api/posts/timeline?scope=all').expect(200);
    const posts = res.body.posts as { uuid: string; mine: boolean }[];
    expect(posts.find((p) => p.uuid === own)?.mine).toBe(true);
    expect(posts.find((p) => p.uuid === other)?.mine).toBe(false);
  });

  it('can take deleting away from members', async () => {
    const byAdmin = await newPost(admin);
    await setScope({ role: 'member', action: 'posts.delete', scope: 'none' }).expect(200);
    await as(member).delete(`/api/posts/${byAdmin}`).expect(403);
    await as(admin).delete(`/api/posts/${byAdmin}`).expect(200);
    await as(admin).delete('/api/auth/permissions').expect(200);
  });
});

describe('gifts and groups', () => {
  it('lets a limited member delete only their own products', async () => {
    const byAdmin = await newProduct(admin);
    const own = await newProduct(limited);
    await as(limited).delete(`/api/gifts/products/${byAdmin}`).expect(403);
    await as(limited).delete(`/api/gifts/products/${own}`).expect(200);
    await as(member).delete(`/api/gifts/products/${byAdmin}`).expect(200);
  });

  it('lets members delete groups, but not limited members (groups have no created_by)', async () => {
    const group = await newGroup(limited);
    await as(limited).delete(`/api/companies/${group}`).expect(403);
    await as(member).delete(`/api/companies/${group}`).expect(200);
  });

  it('refuses «egne» where the rows do not say who made them', async () => {
    const res = await setScope({ role: 'limited', action: 'groups.delete', scope: 'own' }).expect(400);
    expect(res.body.code).toBe('validation');
  });
});

describe('labels, circles, export and clean-up', () => {
  it('lets members manage labels, and limited members only read them', async () => {
    await as(member).post('/api/labels').send({ name: `Venner ${Date.now()}` }).expect(201);
    await as(limited).post('/api/labels').send({ name: 'Nei' }).expect(403);
    await as(limited).get('/api/labels').expect(200);
  });

  it('keeps circles for admins until they let members', async () => {
    await as(member).post('/api/circles').send({ name: 'Foreldre', user_uuids: [] }).expect(403);
    await setScope({ role: 'member', action: 'circles.manage', scope: 'all' }).expect(200);
    await as(member).post('/api/circles').send({ name: 'Foreldre', user_uuids: [] }).expect(201);
    await as(limited).post('/api/circles').send({ name: 'Barn', user_uuids: [] }).expect(403);
  });

  it('keeps export for admins until they let members; the log stays with admins', async () => {
    await as(member).get('/api/export/encryption').expect(403);
    await as(admin).get('/api/export/encryption').expect(200);
    await setScope({ role: 'member', action: 'export', scope: 'all' }).expect(200);
    await as(member).get('/api/export/encryption').expect(200);
    await as(member).get('/api/export/log').expect(403);
  });

  it('keeps clean-up (the bin, duplicates) for admins', async () => {
    for (const m of [member, limited]) {
      await as(m).get('/api/contacts/tools/trash').expect(403);
      await as(m).get('/api/posts/trash').expect(403);
      await as(m).get('/api/contacts/tools/duplicates').expect(403);
    }
    await as(admin).get('/api/contacts/tools/trash').expect(200);
    await as(admin).get('/api/posts/trash').expect(200);
  });
});

describe('the matrix', () => {
  it('shows the defaults, keeps only what differs from them, and resets', async () => {
    await as(admin).delete('/api/auth/permissions').expect(200);
    const fresh = HouseholdPermissions.parse((await as(admin).get('/api/auth/permissions').expect(200)).body);
    expect(fresh.roles).toEqual(DEFAULT_PERMISSIONS);

    await setScope({ role: 'limited', action: 'posts.delete', scope: 'none' }).expect(200);
    await setScope({ role: 'member', action: 'export', scope: 'none' }).expect(200); // the default
    const rows = await db('household_permissions').where({ tenant_id: family.tenantId });
    expect(rows.map((r) => [r.role, r.action, r.scope])).toEqual([['limited', 'posts.delete', 'none']]);
    const changed = HouseholdPermissions.parse((await as(admin).get('/api/auth/permissions').expect(200)).body);
    expect(changed.roles.limited['posts.delete']).toBe('none');
    const me = Me.parse((await as(limited).get('/api/auth/me').expect(200)).body);
    expect(me.permissions['posts.delete']).toBe('none');

    await as(admin).delete('/api/auth/permissions').expect(200);
    expect(await db('household_permissions').where({ tenant_id: family.tenantId })).toHaveLength(0);
  });

  it('refuses an unknown action or role', async () => {
    await setScope({ role: 'admin', action: 'export', scope: 'none' } as never).expect(400);
    await setScope({ role: 'member', action: 'everything', scope: 'all' } as never).expect(400);
  });
});

describe('households are watertight', () => {
  it('gives a system admin no admin rights in a household where they are a member', async () => {
    const other = await createFamily(['Ola', 'Kari']);
    const kari = other.members[1]!;
    await db('users').where({ id: kari.id }).update({ is_system_admin: true });
    try {
      await as(kari).get('/api/auth/members').expect(403);
      await as(kari).get('/api/auth/permissions').expect(403);
      await as(kari).get('/api/contacts/tools/trash').expect(403);
      const me = Me.parse((await as(kari).get('/api/auth/me').expect(200)).body);
      expect(me.permissions).toEqual(DEFAULT_PERMISSIONS.member);
    } finally {
      await db('users').where({ id: kari.id }).update({ is_system_admin: false });
    }
  });

  it('keeps each household’s matrix to itself', async () => {
    const other = await createFamily(['Per']);
    await as(other.members[0]!).put('/api/auth/permissions').send({ role: 'member', action: 'export', scope: 'all' }).expect(200);
    const mine = HouseholdPermissions.parse((await as(admin).get('/api/auth/permissions').expect(200)).body);
    expect(mine.roles.member.export).toBe('none');
  });
});
