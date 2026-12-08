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
      await as(m).put('/api/auth/permissions').send({ role: 'limited', action: 'cleanup', scope: 'all' }).expect(403);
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

  it('lets members delete groups, but not limited members by default', async () => {
    const group = await newGroup(limited);
    await as(limited).delete(`/api/companies/${group}`).expect(403);
    await as(member).delete(`/api/companies/${group}`).expect(200);
  });

  it('refuses «egne» where it means nothing (adding, clean-up)', async () => {
    for (const action of ['contacts.create', 'cleanup'] as const) {
      const res = await setScope({ role: 'limited', action, scope: 'own' }).expect(400);
      expect(res.body.code).toBe('validation');
    }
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

  it('keeps export for admins only: it cannot be given to a role (test/api/export-admin-only.test.ts)', async () => {
    await as(member).get('/api/export/encryption').expect(403);
    await as(admin).get('/api/export/encryption').expect(200);
    const res = await setScope({ role: 'member', action: 'export' as never, scope: 'all' }).expect(400);
    expect(res.body.code).toBe('validation');
    await as(member).get('/api/export/encryption').expect(403);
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
    await setScope({ role: 'member', action: 'cleanup', scope: 'none' }).expect(200); // the default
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
    await as(other.members[0]!).put('/api/auth/permissions').send({ role: 'member', action: 'cleanup', scope: 'all' }).expect(200);
    const mine = HouseholdPermissions.parse((await as(admin).get('/api/auth/permissions').expect(200)).body);
    expect(mine.roles.member.cleanup).toBe('none');
  });
});

// ── «Egne» on what records its maker since migration 097, and what «Endre personer» covers ──

const resetScopes = () => as(admin).delete('/api/auth/permissions').expect(200);

async function newLabel(by: Member) {
  const name = `Lapp ${by.name} ${Date.now()}-${Math.random()}`;
  const res = await as(by).post('/api/labels').send({ name }).expect(201);
  return res.body.label.id as number;
}

async function newWishlist(by: Member, contactUuid: string) {
  const res = await as(by).post('/api/gifts/wishlists').send({ contact_uuid: contactUuid, name: 'Ønsker' }).expect(201);
  return res.body.uuid as string;
}

/** The id of the row (a, b) in relationships. */
async function relationshipId(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((uuid) => db('contacts').where({ uuid }).first('id')));
  const row = await db('relationships').where({ contact_id: x.id, related_contact_id: y.id }).first('id');
  return row.id as number;
}

describe('«egne» on groups, labels and circles', () => {
  it('lets a limited member delete only the groups they made; older groups are nobody’s', async () => {
    await resetScopes();
    await setScope({ role: 'limited', action: 'groups.delete', scope: 'own' }).expect(200);
    const own = await newGroup(limited);
    const byAdmin = await newGroup(admin);
    const old = await newGroup(limited);
    await db('companies').where({ uuid: old }).update({ created_by: null });

    const res = await as(limited).delete(`/api/companies/${byAdmin}`).expect(403);
    expect(res.body.code).toBe('forbidden');
    await as(limited).delete(`/api/companies/${old}`).expect(403);
    await as(limited).delete(`/api/companies/${own}`).expect(200);
    await as(member).delete(`/api/companies/${byAdmin}`).expect(200);
    await resetScopes();
  });

  it('records who made a group from a label', async () => {
    const label = await newLabel(admin);
    const res = await as(member).post('/api/companies/import-from-label').send({ label_id: label }).expect(201);
    const row = await db('companies').where({ uuid: res.body.uuid }).first('created_by');
    expect(row.created_by).toBe(member.id);
  });

  it('lets a limited member manage only their own labels, and put people only on those', async () => {
    await resetScopes();
    await setScope({ role: 'limited', action: 'labels.manage', scope: 'own' }).expect(200);
    const own = await newLabel(limited);
    const byAdmin = await newLabel(admin);
    const person = await newContact(limited, 'Merket');

    await as(limited).put(`/api/labels/${own}`).send({ name: `Min ${Date.now()}` }).expect(200);
    await as(limited).put(`/api/labels/${byAdmin}`).send({ name: 'Ikke min' }).expect(403);
    await as(limited).post(`/api/labels/${own}/contacts`).send({ contact_uuid: person }).expect(201);
    await as(limited).post(`/api/labels/${byAdmin}/contacts`).send({ contact_uuid: person }).expect(403);
    await as(limited).post(`/api/labels/${byAdmin}/contacts/batch`).send({ contact_uuids: [person] }).expect(403);
    await as(limited).delete(`/api/labels/${byAdmin}`).expect(403);

    // Through the person: sending the labels they already have changes nothing and is fine
    await as(limited).put(`/api/contacts/${person}`).send({ labels: [own] }).expect(200);
    await as(limited).put(`/api/contacts/${person}`).send({ labels: [own, byAdmin] }).expect(403);
    await as(admin).post(`/api/labels/${byAdmin}/contacts`).send({ contact_uuid: person }).expect(201);
    await as(limited).put(`/api/contacts/${person}`).send({ labels: [own, byAdmin], nickname: 'x' }).expect(200);
    await as(limited).put(`/api/contacts/${person}`).send({ labels: [own] }).expect(403);
    await as(limited).post('/api/contacts').send({ first_name: 'Ny', last_name: 'Test', labels: [byAdmin] }).expect(403);
    await as(limited)
      .post('/api/companies/import-from-label')
      .send({ label_id: byAdmin, delete_label: true })
      .expect(403);
    expect(await db('labels').where({ id: byAdmin }).first('id')).toBeTruthy();

    await as(limited).delete(`/api/labels/${own}`).expect(200);
    await resetScopes();
  });

  it('shows a limited member only their own circles, and lets them change only those', async () => {
    await resetScopes();
    const adminCircle = await as(admin).post('/api/circles').send({ name: `Voksne ${Date.now()}`, user_uuids: [] }).expect(201);
    const byAdmin = adminCircle.body.circle.uuid as string;
    await setScope({ role: 'limited', action: 'circles.manage', scope: 'own' }).expect(200);
    const ownCircle = await as(limited).post('/api/circles').send({ name: `Venner ${Date.now()}`, user_uuids: [] }).expect(201);
    const own = ownCircle.body.circle.uuid as string;

    const listed = (await as(limited).get('/api/circles').expect(200)).body.circles as { uuid: string }[];
    expect(listed.map((c) => c.uuid)).toEqual([own]);
    await as(limited).put(`/api/circles/${byAdmin}`).send({ name: 'Nei' }).expect(403);
    await as(limited).delete(`/api/circles/${byAdmin}`).expect(403);
    await as(limited).put(`/api/circles/${own}`).send({ name: `Gode venner ${Date.now()}` }).expect(200);
    await as(limited).delete(`/api/circles/${own}`).expect(200);
    await resetScopes();
  });
});

describe('wishes and product links are «slette gaver»', () => {
  it('lets a limited member delete only the wishes and links they added', async () => {
    await resetScopes();
    const list = await newWishlist(admin, limited.contactUuid);
    const product = await newProduct(admin);
    const wishOf = async (by: Member) => {
      const res = await as(by).post(`/api/gifts/wishlists/${list}/items`).send({ title: `Ønske ${by.name}` }).expect(201);
      return res.body.id as number;
    };
    const linkOf = async (by: Member) => {
      const url = `https://butikk.example/${by.name}`;
      const res = await as(by).post(`/api/gifts/products/${product}/links`).send({ url }).expect(201);
      return res.body.id as number;
    };
    const adminWish = await wishOf(admin);
    const ownWish = await wishOf(limited);
    const adminLink = await linkOf(admin);
    const ownLink = await linkOf(limited);

    await as(limited).delete(`/api/gifts/wishlists/${list}/items/${adminWish}`).expect(403);
    await as(limited).delete(`/api/gifts/products/links/${adminLink}`).expect(403);
    await as(limited).delete(`/api/gifts/wishlists/${list}/items/${ownWish}`).expect(200);
    await as(limited).delete(`/api/gifts/products/links/${ownLink}`).expect(200);
    // Members delete anyone's by default
    await as(member).delete(`/api/gifts/wishlists/${list}/items/${adminWish}`).expect(200);
    await as(member).delete(`/api/gifts/products/links/${adminLink}`).expect(200);
  });

  it('follows the matrix: no deleting wishes with «Ingen»', async () => {
    await resetScopes();
    const list = await newWishlist(member, member.contactUuid);
    const res = await as(member).post(`/api/gifts/wishlists/${list}/items`).send({ title: 'Sykkel' }).expect(201);
    await setScope({ role: 'member', action: 'gifts.delete', scope: 'none' }).expect(200);
    await as(member).delete(`/api/gifts/wishlists/${list}/items/${res.body.id}`).expect(403);
    await resetScopes();
    await as(member).delete(`/api/gifts/wishlists/${list}/items/${res.body.id}`).expect(200);
  });
});

describe('addresses and relationships are «Endre personer»', () => {
  it('lets a limited member with «egne» change addresses only of their own people', async () => {
    await resetScopes();
    const byAdmin = await newContact(admin, 'Nabo');
    const own = await newContact(limited, 'Kompis');
    const created = await as(admin).post('/api/addresses').send({ contact_uuid: byAdmin, street: 'Storgata 1', city: 'Oslo' }).expect(201);
    const adminAddress = created.body.address.id as number;
    await setScope({ role: 'limited', action: 'contacts.edit', scope: 'own' }).expect(200);

    const res = await as(limited)
      .post('/api/addresses')
      .send({ contact_uuid: byAdmin, street: 'Lillegata 2', city: 'Oslo' })
      .expect(403);
    expect(res.body.code).toBe('forbidden');
    await as(limited).put(`/api/addresses/${adminAddress}`).send({ street: 'Storgata 3' }).expect(403);
    await as(limited).delete(`/api/addresses/contact/${byAdmin}/${adminAddress}`).expect(403);
    await as(limited).patch(`/api/addresses/contact/${byAdmin}/${adminAddress}/move-out`).send({}).expect(403);

    // Their own person may move in with the neighbour, but the shared address stays as it is
    await as(limited).post('/api/addresses/link').send({ contact_uuid: own, address_id: adminAddress }).expect(201);
    await as(limited).put(`/api/addresses/${adminAddress}`).send({ street: 'Storgata 5' }).expect(403);
    const ownCreated = await as(limited).post('/api/addresses').send({ contact_uuid: own, street: 'Skogveien 4', city: 'Oslo' }).expect(201);
    await as(limited).put(`/api/addresses/${ownCreated.body.address.id}`).send({ street: 'Skogveien 6' }).expect(200);
    await as(limited).delete(`/api/addresses/contact/${own}/${adminAddress}`).expect(200);
    await resetScopes();
  });

  it('turns addresses off with «Ingen»', async () => {
    await resetScopes();
    const person = await newContact(member, 'Adresseløs');
    await setScope({ role: 'member', action: 'contacts.edit', scope: 'none' }).expect(200);
    await as(member).post('/api/addresses').send({ contact_uuid: person, street: 'Veien 1' }).expect(403);
    await resetScopes();
    await as(member).post('/api/addresses').send({ contact_uuid: person, street: 'Veien 1' }).expect(201);
  });

  it('lets a limited member with «egne» relate anyone they see, and change only what they added', async () => {
    await resetScopes();
    const mor = await newContact(admin, 'Mor');
    const far = await newContact(admin, 'Far');
    const barn = await newContact(admin, 'Barn');
    await as(admin).post('/api/relationships').send({ contact_uuid: mor, related_contact_uuid: far, type: 'spouse' }).expect(201);
    const parents = await relationshipId(mor, far);
    await setScope({ role: 'limited', action: 'contacts.edit', scope: 'own' }).expect(200);

    // Genealogy: people someone else added can still be related
    await as(limited).post('/api/relationships').send({ contact_uuid: barn, related_contact_uuid: mor, type: 'parent' }).expect(201);
    const theirs = await relationshipId(barn, mor);
    expect((await db('relationships').where({ id: theirs }).first('created_by')).created_by).toBe(limited.id);
    // ... and what they added is theirs to change and remove
    await as(limited).put(`/api/relationships/${theirs}`).send({ notes: 'Mora til Barn' }).expect(200);
    await as(limited).put(`/api/relationships/${theirs}`).send({ swap: true }).expect(200);

    // Someone else's relationship is not
    const denied = await as(limited).put(`/api/relationships/${parents}`).send({ notes: 'x' }).expect(403);
    expect(denied.body.code).toBe('forbidden');
    await as(limited).delete(`/api/relationships/${parents}`).expect(403);
    // Older rows (no maker) are nobody's own
    await db('relationships').where({ id: theirs }).update({ created_by: null });
    await as(limited).put(`/api/relationships/${theirs}`).send({ notes: 'y' }).expect(403);
    await db('relationships').where({ id: theirs }).update({ created_by: limited.id });
    await as(limited).delete(`/api/relationships/${theirs}`).expect(200);

    // Members keep «Alle»: anyone's relationships
    await as(member).put(`/api/relationships/${parents}`).send({ notes: 'Gift' }).expect(200);
    await resetScopes();
  });

  it('tells the person page and the tree which relationships the user added', async () => {
    await resetScopes();
    const a = await newContact(admin, 'Eldre');
    const b = await newContact(admin, 'Yngre');
    const c = await newContact(admin, 'Tredje');
    await as(admin).post('/api/relationships').send({ contact_uuid: a, related_contact_uuid: b, type: 'sibling' }).expect(201);
    await as(limited).post('/api/relationships').send({ contact_uuid: a, related_contact_uuid: c, type: 'friend' }).expect(201);
    const profile = (await as(limited).get(`/api/contacts/${a}/profile`).expect(200)).body;
    const mine = Object.fromEntries(profile.relations.map((r: { person: { uuid: string }; mine: boolean }) => [r.person.uuid, r.mine]));
    expect(mine).toEqual({ [b]: false, [c]: true });
    const graph = (await as(limited).get('/api/relationships/graph').expect(200)).body;
    const edges = graph.relationships.filter((r: { a: string }) => r.a === a);
    expect(Object.fromEntries(edges.map((r: { b: string; mine: boolean }) => [r.b, r.mine]))).toEqual({ [b]: false, [c]: true });
  });

  it('lets nobody relate people with «Ingen»', async () => {
    await resetScopes();
    const x = await newContact(admin, 'X');
    const y = await newContact(admin, 'Y');
    await setScope({ role: 'member', action: 'contacts.edit', scope: 'none' }).expect(200);
    await as(member).post('/api/relationships').send({ contact_uuid: x, related_contact_uuid: y, type: 'friend' }).expect(403);
    await resetScopes();
  });
});
