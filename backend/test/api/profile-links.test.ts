// «Hent fra profil»: POST /api/contacts/by-links finds the people whose LinkedIn or Facebook
// field is the same profile as a link from the Chrome extension, however either was written,
// and never someone the caller may not see or another family's people.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProfileLinkMatches, profileLinkKey } from '../../../shared/contracts/src/index.ts';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;
let kari: Member;
let other: Member;
let types: Record<string, number>;

async function person(body: object, who = ola): Promise<string> {
  return (await as(who).post('/api/contacts').send(body).expect(201)).body.contact.uuid as string;
}

async function field(uuid: string, type: string, value: string, who = ola) {
  await as(who)
    .post(`/api/contacts/${uuid}/fields`)
    .send({ field_type_id: types[type], value })
    .expect(201);
}

async function lookup(urls: string[], who = ola) {
  const res = await as(who).post('/api/contacts/by-links').send({ urls }).expect(200);
  return ProfileLinkMatches.parse(res.body).links.map((l) => l.people.map((p) => p.first_name).sort());
}

beforeAll(async () => {
  [ola, kari] = (await createFamily(['Ola', 'Kari'])).members as [Member, Member];
  [other] = (await createFamily(['Per'])).members as [Member];
  const list = (await as(ola).get('/api/contacts/field-types/list').expect(200)).body.types as {
    id: number;
    name: string;
  }[];
  types = Object.fromEntries(list.map((t) => [t.name, t.id]));
});

afterAll(async () => {
  await db.destroy();
});

describe('POST /api/contacts/by-links', () => {
  it('needs a login and a list of links', async () => {
    await request(app).post('/api/contacts/by-links').send({ urls: ['https://www.linkedin.com/in/x/'] }).expect(401);
    await as(ola).post('/api/contacts/by-links').send({ urls: [] }).expect(400);
    await as(ola).post('/api/contacts/by-links').send({}).expect(400);
  });

  it('matches a link however it was stored, one answer per link in order', async () => {
    const marte = await person({ first_name: 'Marte', last_name: 'Haugen' });
    const lars = await person({ first_name: 'Lars', last_name: 'Ødegård' });
    const sofie = await person({ first_name: 'Sofie', last_name: 'Berg' });
    const nils = await person({ first_name: 'Nils', last_name: 'Holm' });
    await field(marte, 'linkedin', 'https://no.linkedin.com/in/Marte-Haugen-123/');
    await field(lars, 'linkedin', 'lars-odegard'); // a bare username, as v1 let it be typed
    await field(sofie, 'facebook', 'm.facebook.com/profile.php?id=100004455667788&ref=bookmarks');
    await field(nils, 'website', 'https://www.facebook.com/Nils.Holm'); // under «website»

    expect(
      await lookup([
        'https://www.linkedin.com/in/marte-haugen-123/',
        'https://www.linkedin.com/in/lars-odegard/details/experience/',
        'https://www.facebook.com/profile.php?id=100004455667788',
        'https://www.facebook.com/nilsholm',
        'https://www.facebook.com/somebody.else',
        'not a link'
      ])
    ).toEqual([['Marte'], ['Lars'], ['Sofie'], ['Nils'], [], []]);
  });

  it('answers with people only the caller may see', async () => {
    const secret = await person({ first_name: 'Hemmelig', visibility: 'private' }, kari);
    await field(secret, 'linkedin', 'https://www.linkedin.com/in/hemmelig/', kari);
    const elsewhere = await person({ first_name: 'Fremmed' }, other);
    await field(elsewhere, 'linkedin', 'https://www.linkedin.com/in/fremmed/', other);

    expect(await lookup(['https://www.linkedin.com/in/hemmelig/'], ola)).toEqual([[]]);
    expect(await lookup(['https://www.linkedin.com/in/hemmelig/'], kari)).toEqual([['Hemmelig']]);
    expect(await lookup(['https://www.linkedin.com/in/fremmed/'], ola)).toEqual([[]]);
  });
});

describe('profileLinkKey', () => {
  it('boils every way of writing a profile down to one key', () => {
    expect(profileLinkKey('https://www.linkedin.com/in/Ola-Nordmann/')).toBe('linkedin:ola-nordmann');
    expect(profileLinkKey('linkedin.com/in/ola-nordmann')).toBe('linkedin:ola-nordmann');
    expect(profileLinkKey('ola-nordmann', 'linkedin')).toBe('linkedin:ola-nordmann');
    expect(profileLinkKey('https://www.linkedin.com/in/%C3%B8yvind-r%C3%B8d/')).toBe('linkedin:øyvind-rød');
    expect(profileLinkKey('https://www.facebook.com/profile.php?id=123&sk=about')).toBe('facebook:id:123');
    expect(profileLinkKey('https://www.facebook.com/people/Kari-Nordby/100012345/')).toBe('facebook:id:100012345');
    expect(profileLinkKey('https://m.facebook.com/Kari.Nordby/about')).toBe('facebook:karinordby');
    expect(profileLinkKey('kari.nordby', 'facebook')).toBe('facebook:karinordby');
    expect(profileLinkKey('123456', 'facebook')).toBe('facebook:id:123456');
  });

  it('is null for anything that is not a person’s profile', () => {
    for (const value of [
      'https://www.linkedin.com/company/fosen-ikt/',
      'https://www.facebook.com/groups/12345',
      'https://www.facebook.com/',
      'https://example.com/in/ola',
      'ola nordmann'
    ]) {
      expect(profileLinkKey(value), value).toBeNull();
    }
    expect(profileLinkKey('ola-nordmann')).toBeNull();
  });
});
