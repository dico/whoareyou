// What a portal guest may do (docs/portal.md «Rights per guest»): each right on and off, as
// the API enforces it, and the two pages a right opens: Ønskelister (the share link's rules,
// and the guest's own list kept by the guest) and Slektstre (the closest family, never a
// sensitive or private person). The answers match the contracts strictly.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PortalMe,
  PortalSignedIn,
  PortalTree,
  PortalWishCreated,
  PortalWishlists,
  PortalWishPerson,
  PortalWish
} from '../../../shared/contracts/src/index.ts';
import { config } from '../../src/config/index.js';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let admin: Member;
let guestUuid: string;
let token: string;
let teo: string;
let ella: string;
let mor: string;
let besta: string;
let skjult: string;
let privat: string;
let fremmed: string;
let ellaList: string;
const password = 'teo-er-best-1';

const guest = {
  get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url: string) => request(app).post(url).set('Authorization', `Bearer ${token}`),
  put: (url: string) => request(app).put(url).set('Authorization', `Bearer ${token}`),
  delete: (url: string) => request(app).delete(url).set('Authorization', `Bearer ${token}`)
};

const strictLists = PortalWishlists.extend({
  people: PortalWishPerson.extend({ items: PortalWish.strict().array() }).strict().array()
}).strict();

async function rights(values: Record<string, boolean>) {
  await as(admin).put(`/api/portal-admin/guests/${guestUuid}`).send({ rights: values }).expect(200);
}

async function lists() {
  return strictLists.parse((await guest.get('/api/portal/wishlists').expect(200)).body).people;
}

beforeAll(async () => {
  config.portal.enabled = true;
  const family = await createFamily(['Far']);
  [admin] = family.members as [Member];
  await db('tenants').where({ id: family.tenantId }).update({ portal_enabled: true });
  const person = async (first_name: string, extra: Record<string, unknown> = {}) =>
    (await as(admin).post('/api/contacts').send({ first_name, ...extra }).expect(201)).body.contact.uuid as string;
  teo = await person('Teo');
  ella = await person('Ella');
  mor = await person('Mor');
  besta = await person('Besta');
  skjult = await person('Skjult');
  privat = await person('Privat', { visibility: 'private' });
  fremmed = await person('Fremmed');
  const relate = (a: string, b: string, type: string) =>
    as(admin).post('/api/relationships').send({ contact_uuid: a, related_contact_uuid: b, type }).expect(201);
  await relate(ella, mor, 'parent'); // Mor is Ella's mother
  await relate(teo, mor, 'parent');
  await relate(mor, besta, 'parent');
  await relate(ella, skjult, 'parent'); // a sensitive parent never shows
  await relate(ella, privat, 'sibling'); // nor a private sibling
  await db('contacts').where({ uuid: skjult }).update({ is_sensitive: true });

  // Ella's list: an open wish, one for the household only, and one bought
  ellaList = (await as(admin).post('/api/gifts/wishlists').send({ contact_uuid: ella, name: 'Ønskeliste' }).expect(201))
    .body.uuid;
  const wish = async (list: string, title: string, extra: Record<string, unknown> = {}) =>
    (await as(admin).post(`/api/gifts/wishlists/${list}/items`).send({ title, ...extra }).expect(201)).body.id as number;
  await wish(ellaList, 'Sykkel');
  await wish(ellaList, 'Hemmelig', { on_shared_links: false });
  const bought = await wish(ellaList, 'Kjøpt');
  await as(admin).put(`/api/gifts/wishlists/${ellaList}/items/${bought}`).send({ is_fulfilled: true }).expect(200);

  const email = `teo-${family.tenantId}@test.local`;
  guestUuid = (
    await as(admin)
      .post('/api/portal-admin/guests')
      .send({ display_name: 'Teo', email, password, linked_contact_uuid: teo, contact_uuids: [ella] })
      .expect(201)
  ).body.uuid;
  const signed = await request(app).post('/api/portal/auth/login').send({ email, password }).expect(200);
  token = PortalSignedIn.strict().parse(signed.body).token;
});

afterAll(async () => {
  config.portal.enabled = false;
  await db.destroy();
});

describe('rights per guest', () => {
  it('a new guest may write, and nothing more', async () => {
    const me = PortalMe.strict().parse((await guest.get('/api/portal/me').expect(200)).body);
    expect(me.rights).toEqual({ can_post: true, see_wishlists: false, edit_own_wishes: false, see_tree: false });
    await guest.get('/api/portal/wishlists').expect(403);
    await guest.post('/api/portal/wishes').send({ title: 'Lego' }).expect(403);
    await guest.get('/api/portal/tree').expect(403);
  });

  it('without can_post the guest reads and hearts, but writes no post or comment', async () => {
    const post = (await as(admin).post('/api/posts').send({ body: 'Ella på ski', about_contact_uuid: ella }).expect(201))
      .body.post.uuid as string;
    const own = (await guest.post('/api/portal/posts').send({ body: 'Fra Teo', contact_uuid: ella }).expect(201)).body.post
      .uuid as string;
    await rights({ can_post: false });
    expect(PortalMe.parse((await guest.get('/api/portal/me').expect(200)).body).rights.can_post).toBe(false);
    await guest.post('/api/portal/posts').send({ body: 'Igjen', contact_uuid: ella }).expect(403);
    await guest.put(`/api/portal/posts/${own}`).send({ body: 'Endret' }).expect(403);
    await guest.post(`/api/portal/posts/${post}/comments`).send({ body: 'Fint' }).expect(403);
    await guest.post(`/api/portal/posts/${post}/reactions`).expect(200);
    await guest.get('/api/portal/timeline').expect(200);
    // What they wrote is still theirs to take back
    await guest.delete(`/api/portal/posts/${own}`).expect(200);
    await rights({ can_post: true });
    await guest.post(`/api/portal/posts/${post}/comments`).send({ body: 'Fint' }).expect(201);
  });

  it('see_wishlists: the people’s lists as a share link shows them', async () => {
    await rights({ see_wishlists: true });
    const people = await lists();
    expect(people.map((p) => p.uuid)).toEqual([ella]);
    expect(people[0]).toMatchObject({ own: false, editable: false });
    expect(people[0]!.items.map((i) => i.title)).toEqual(['Sykkel']);
    await guest.post('/api/portal/wishes').send({ title: 'Lego' }).expect(403);
  });

  it('edit_own_wishes: the guest keeps their own list, and only that one', async () => {
    await rights({ edit_own_wishes: true });
    const created = PortalWishCreated.strict().parse(
      (
        await guest
          .post('/api/portal/wishes')
          .send({ title: 'Lego 42100', notes: 'Den store', url: 'lego.com/42100', list_name: 'Ønskeliste' })
          .expect(201)
      ).body
    );
    const first = await lists();
    let own = first[0];
    const other = first[1];
    expect(own).toMatchObject({ uuid: teo, own: true, editable: true });
    expect(own!.items).toMatchObject([
      { id: created.id, title: 'Lego 42100', notes: 'Den store', url: 'https://lego.com/42100' }
    ]);
    expect(other!.uuid).toBe(ella);
    // The family sees it on Teo's list, and on share links
    const teoLists = (await as(admin).get(`/api/gifts/wishlists?contact_uuid=${teo}`).expect(200)).body.wishlists;
    expect(teoLists).toHaveLength(1);

    await guest.put(`/api/portal/wishes/${created.id}`).send({ title: 'Lego 42115', url: null }).expect(200);
    [own] = await lists();
    expect(own!.items[0]).toMatchObject({ title: 'Lego 42115', url: null });
    await guest.put('/api/portal/wishes/abc').send({ title: 'x' }).expect(404);

    // Not someone else's wish
    const ellaWish = other!.items[0]!.id;
    await guest.put(`/api/portal/wishes/${ellaWish}`).send({ title: 'Bil' }).expect(404);
    await guest.delete(`/api/portal/wishes/${ellaWish}`).expect(404);

    // A wish the family marked as bought for Teo still shows as open to him
    const teoList = teoLists[0].uuid as string;
    const surprise = (await as(admin).post(`/api/gifts/wishlists/${teoList}/items`).send({ title: 'Ski' }).expect(201))
      .body.id as number;
    await as(admin).put(`/api/gifts/wishlists/${teoList}/items/${surprise}`).send({ is_fulfilled: true }).expect(200);
    [own] = await lists();
    expect(own!.items.map((i) => i.title)).toContain('Ski');

    await guest.delete(`/api/portal/wishes/${created.id}`).expect(200);
    [own] = await lists();
    expect(own!.items.map((i) => i.title)).not.toContain('Lego 42115');
  });

  it('edit_own_wishes needs the guest linked to a person', async () => {
    await as(admin).put(`/api/portal-admin/guests/${guestUuid}`).send({ linked_contact_uuid: null }).expect(200);
    const me = PortalMe.parse((await guest.get('/api/portal/me').expect(200)).body);
    expect(me.rights.edit_own_wishes).toBe(false);
    await guest.post('/api/portal/wishes').send({ title: 'Lego' }).expect(403);
    await as(admin).put(`/api/portal-admin/guests/${guestUuid}`).send({ linked_contact_uuid: teo }).expect(200);
    await rights({ see_wishlists: false, edit_own_wishes: false });
    await guest.get('/api/portal/wishlists').expect(403);
  });

  it('see_tree: the closest family, names and pictures only, nobody sensitive or private', async () => {
    await guest.get('/api/portal/tree').expect(403);
    await rights({ see_tree: true });
    const tree = PortalTree.strict().parse((await guest.get('/api/portal/tree').expect(200)).body);
    expect(tree.center).toEqual([ella]);
    const shown = tree.people.map((p) => p.uuid);
    expect(shown).toEqual(expect.arrayContaining([ella, mor, besta, teo]));
    expect(shown).not.toContain(skjult);
    expect(shown).not.toContain(privat);
    expect(shown).not.toContain(fremmed);
    for (const r of tree.relationships) {
      expect(shown).toContain(r.a);
      expect(shown).toContain(r.b);
    }
    expect(JSON.stringify(tree)).not.toMatch(/birth|death|email|phone/);
    await rights({ see_tree: false });
    await guest.get('/api/portal/tree').expect(403);
  });
});
