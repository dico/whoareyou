// The address page (v2 /addresses/:id, v1's address-detail.js): who lives and lived at an
// address, only among the people the caller can see, with moving dates as days, and the
// dates changed per stay (PATCH /api/addresses/residents/:linkId).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AddressDetail, AddressSearch } from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
let per: Member;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  [per] = (await createFamily(['Per'])).members as [Member];
});

afterAll(async () => {
  await db.destroy();
});

async function person(body: object, who = ola): Promise<string> {
  return (await as(who).post('/api/contacts').send(body).expect(201)).body.contact.uuid as string;
}

async function detail(id: number, who = ola) {
  return AddressDetail.parse((await as(who).get(`/api/addresses/${id}`).expect(200)).body);
}

describe('address page', () => {
  let address!: number;
  let ella!: string;
  let jakob!: string;
  let secret!: string;

  beforeAll(async () => {
    ella = await person({ first_name: 'Ella', last_name: 'Nordby' });
    jakob = await person({ first_name: 'Jakob', last_name: 'Nordby' });
    secret = await person({ first_name: 'Hemmelig', visibility: 'private' });
    address = (
      await as(ola)
        .post('/api/addresses')
        .send({ contact_uuid: ella, street: 'Fjordgata 12', postal_code: '7010', city: 'Trondheim' })
        .expect(201)
    ).body.address.id as number;
    await as(ola).post('/api/addresses/link').send({ contact_uuid: secret, address_id: address }).expect(201);
  });

  it('shows who lives there among the people you can see', async () => {
    const page = await detail(address);
    expect(page.address).toMatchObject({ id: address, street: 'Fjordgata 12', postal_code: '7010', city: 'Trondheim' });
    expect(page.currentResidents.map((r) => r.first_name)).toEqual(['Ella', 'Hemmelig']);
    // Ola's private person is not Kari's to see
    expect((await detail(address, kari)).currentResidents.map((r) => r.first_name)).toEqual(['Ella']);
    // Another household gets nothing
    await as(per).get(`/api/addresses/${address}`).expect(404);
    await as(ola).get('/api/addresses/nope').expect(404);
  });

  it('adds someone who lived there before, with days for dates', async () => {
    await as(ola)
      .post('/api/addresses/link')
      .send({ contact_uuid: jakob, address_id: address, moved_in_at: '2015-03-01', moved_out_at: '2019-06-30' })
      .expect(201);
    const page = await detail(address);
    expect(page.previousResidents).toEqual([
      expect.objectContaining({ uuid: jakob, moved_in_at: '2015-03-01', moved_out_at: '2019-06-30' })
    ]);
    // A stay that ends before it starts
    await as(ola)
      .post('/api/addresses/link')
      .send({ contact_uuid: jakob, address_id: address, moved_in_at: '2020-01-01', moved_out_at: '2019-01-01' })
      .expect(400);
  });

  it('changes the moving dates of one stay', async () => {
    const stay = (await detail(address)).currentResidents.find((r) => r.uuid === ella);
    if (!stay) throw new Error('Ella lives there');
    await as(ola).patch(`/api/addresses/residents/${stay.link_id}`).send({ moved_in_at: '2020-08-15' }).expect(200);
    expect((await detail(address)).currentResidents.find((r) => r.uuid === ella)?.moved_in_at).toBe('2020-08-15');

    // Moving out makes her a former resident; before moving in is refused
    await as(ola)
      .patch(`/api/addresses/residents/${stay.link_id}`)
      .send({ moved_out_at: '2020-01-01' })
      .expect(400);
    await as(ola).patch(`/api/addresses/residents/${stay.link_id}`).send({ moved_out_at: '2024-05-01' }).expect(200);
    const page = await detail(address);
    expect(page.currentResidents.map((r) => r.uuid)).not.toContain(ella);
    expect(page.previousResidents.map((r) => r.uuid)).toEqual([ella, jakob]);

    // Back again, with the date cleared
    await as(ola).patch(`/api/addresses/residents/${stay.link_id}`).send({ moved_out_at: null }).expect(200);
    expect((await detail(address)).currentResidents.map((r) => r.uuid)).toContain(ella);
  });

  it('finds an address by street or by who lives there, among people you can see', async () => {
    const search = async (q: string, who = ola) =>
      AddressSearch.parse((await as(who).get(`/api/addresses/search?q=${encodeURIComponent(q)}`).expect(200)).body)
        .results;
    expect((await search('fjordgata 12')).map((r) => r.first_name).sort()).toEqual(['Ella', 'Hemmelig']);
    expect((await search('ella trondheim')).map((r) => [r.address_id, r.street])).toEqual([[address, 'Fjordgata 12']]);
    expect((await search('Hemmelig', kari)).length).toBe(0);
    expect((await search('Fjordgata', per)).length).toBe(0);
    expect((await search('100%')).length).toBe(0);
  });

  it('does not let you change a stay you cannot see or that is not in your household', async () => {
    const hidden = (await detail(address)).currentResidents.find((r) => r.uuid === secret);
    if (!hidden) throw new Error('Ola sees his own private person');
    await as(kari).patch(`/api/addresses/residents/${hidden.link_id}`).send({ moved_in_at: '2020-01-01' }).expect(404);
    await as(per).patch(`/api/addresses/residents/${hidden.link_id}`).send({ moved_in_at: '2020-01-01' }).expect(404);
  });
});
