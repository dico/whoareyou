import { describe, expect, it } from 'vitest';
import {
  addressState,
  birthdayState,
  directoryFromHash,
  hitMatch,
  hitProfile,
  hitsFor,
  contactState,
  endDate,
  familyChoice,
  groupKey,
  linkState,
  membershipState,
  nameMatches,
  phoneKey,
  placeState,
  profileFromHash,
  related,
  schoolDates,
  startDate
} from './profile-import.ts';
import { rowFor } from './relations.ts';

/** What the extension does (extension/background.js): JSON → UTF-8 → base64url. */
function hashOf(data: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return '#p=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const linkedin = {
  v: 1,
  kind: 'profile',
  source: 'linkedin',
  url: 'https://www.linkedin.com/in/marte-haugen/',
  name: '  Marte   Haugen ',
  headline: 'Prosjektleder i Fosen IKT',
  photo_url: 'https://media.licdn.com/dms/image/marte.jpg',
  location: 'Trondheim, Trøndelag, Norge',
  hometown: null,
  birthday: null,
  jobs: [
    {
      company: 'Fosen IKT AS',
      title: 'Prosjektleder',
      start: { year: 2021, month: 3 },
      end: null,
      current: true
    },
    {
      company: 'NTNU',
      title: 'Stipendiat',
      start: { year: 2016, month: null },
      end: { year: 2020, month: 12 },
      current: false
    },
    { company: '', title: 'Uten firma' },
    { company: 'Rart', start: { year: 1200 }, end: { year: 'nå' } }
  ],
  education: [
    { school: 'NTNU', degree: 'Master, Informatikk', start_year: 2014, end_year: 2016 },
    { school: 'Bakvendt', start_year: 2010, end_year: 2008 }
  ],
  family: [],
  family_count: null
};

describe('profileFromHash', () => {
  it('reads a LinkedIn profile and cleans it', () => {
    const p = profileFromHash(hashOf(linkedin));
    expect(p).toMatchObject({
      source: 'linkedin',
      url: 'https://www.linkedin.com/in/marte-haugen/',
      name: 'Marte Haugen',
      photo: 'https://media.licdn.com/dms/image/marte.jpg',
      location: 'Trondheim, Trøndelag, Norge'
    });
    expect(p?.jobs).toEqual([
      {
        company: 'Fosen IKT AS',
        title: 'Prosjektleder',
        start: { year: 2021, month: 3 },
        end: null,
        current: true
      },
      {
        company: 'NTNU',
        title: 'Stipendiat',
        start: { year: 2016, month: null },
        end: { year: 2020, month: 12 },
        current: false
      },
      { company: 'Rart', title: null, start: null, end: null, current: false }
    ]);
    expect(p?.education).toEqual([
      { school: 'NTNU', degree: 'Master, Informatikk', start_year: 2014, end_year: 2016 },
      { school: 'Bakvendt', degree: null, start_year: 2008, end_year: 2010 }
    ]);
  });

  it('turns away what is not a profile on its own site', () => {
    expect(profileFromHash('')).toBeNull();
    expect(profileFromHash('#p=not-base64!')).toBeNull();
    expect(profileFromHash(hashOf({ ...linkedin, kind: 'product' }))).toBeNull();
    expect(profileFromHash(hashOf({ ...linkedin, source: 'myspace' }))).toBeNull();
    expect(
      profileFromHash(hashOf({ ...linkedin, url: 'https://evil.example/in/marte' }))
    ).toBeNull();
    expect(
      profileFromHash(hashOf({ ...linkedin, url: 'javascript:alert(1)//linkedin.com' }))
    ).toBeNull();
    expect(
      profileFromHash(hashOf({ ...linkedin, url: 'https://www.linkedin.com.evil.example/in/x' }))
    ).toBeNull();
  });

  it('drops a picture that is not a web address, and odd birthdays and family', () => {
    const p = profileFromHash(
      hashOf({
        ...linkedin,
        source: 'facebook',
        url: 'https://www.facebook.com/christine.andresen',
        photo_url: 'data:image/png;base64,AAAA',
        birthday: { day: 31, month: 2, year: null },
        family: [
          {
            name: 'Kiara Andresen',
            relation: 'Datter',
            url: 'https://www.facebook.com/kiara.andresen'
          },
          { name: 'Ola', relation: 'Bror', url: 'https://evil.example/ola' },
          { name: '', relation: 'Far' }
        ],
        family_count: 11
      })
    );
    expect(p?.photo).toBeNull();
    expect(p?.birthday).toBeNull();
    expect(p?.family).toEqual([
      {
        name: 'Kiara Andresen',
        relation: 'Datter',
        url: 'https://www.facebook.com/kiara.andresen'
      },
      { name: 'Ola', relation: 'Bror', url: null }
    ]);
    expect(p?.familyCount).toBe(11);
    const born = profileFromHash(
      hashOf({ ...linkedin, birthday: { day: 9, month: 1, year: null } })
    );
    expect(born?.birthday).toEqual({ day: 9, month: 1, year: null });
  });

  it('keeps phone numbers and e-mail from «Kontaktinformasjon», and drops what is not one', () => {
    const p = profileFromHash(
      hashOf({
        ...linkedin,
        phones: [
          { value: '97505537', label: 'privat' },
          { value: '+47 975 05 538', label: null },
          { value: 'ring meg', label: 'Mobil' },
          { value: '123' }
        ],
        emails: ['marianne@example.no', 'ikke en adresse', 42]
      })
    );
    expect(p?.phones).toEqual([
      { value: '97505537', label: 'privat' },
      { value: '+47 975 05 538', label: null }
    ]);
    expect(p?.emails).toEqual(['marianne@example.no']);
    expect(profileFromHash(hashOf(linkedin))?.phones).toEqual([]);
  });
});

describe('who it is', () => {
  const people = [
    { uuid: 'a', first_name: 'Kari Marie', last_name: 'Nordby' },
    { uuid: 'b', first_name: 'Øyvind', last_name: 'Ødegård' },
    { uuid: 'c', first_name: 'Ola', last_name: 'Nordby' },
    { uuid: 'd', first_name: 'Ola', last_name: 'Nordby' }
  ];
  it('matches the whole name without accents or case, else first and last word', () => {
    expect(nameMatches('oyvind odegard', people).map((p) => p.uuid)).toEqual(['b']);
    expect(nameMatches('Kari Nordby', people).map((p) => p.uuid)).toEqual(['a']);
    expect(nameMatches('Ola Nordby', people).map((p) => p.uuid)).toEqual(['c', 'd']);
    expect(nameMatches('Kari', people)).toEqual([]);
    expect(nameMatches(null, people)).toEqual([]);
  });
});

describe('what is new', () => {
  const profile = { source: 'linkedin' as const, url: 'https://www.linkedin.com/in/marte-haugen/' };

  it('the link: there already in another spelling, another one of the kind, or none', () => {
    expect(
      linkState(profile, [{ type: 'linkedin', value: 'linkedin.com/in/Marte-Haugen' }]).state
    ).toBe('same');
    expect(linkState(profile, [{ type: 'linkedin', value: 'marte-haugen' }]).state).toBe('same');
    expect(
      linkState(profile, [{ type: 'linkedin', value: 'https://linkedin.com/in/marte-h' }])
    ).toEqual({
      state: 'differs',
      now: 'https://linkedin.com/in/marte-h'
    });
    expect(linkState(profile, [{ type: 'facebook', value: 'marte' }]).state).toBe('new');
  });

  it('a phone number or e-mail: the same with or without +47, spaces or capitals', () => {
    expect(phoneKey('+47 975 05 537')).toBe('97505537');
    expect(phoneKey('0047 97505537')).toBe('97505537');
    const fields = [
      { type: 'phone', value: '975 05 537' },
      { type: 'email', value: 'Marianne@Example.no' }
    ];
    expect(contactState('phone', '+4797505537', fields)).toBe('same');
    expect(contactState('phone', '97505538', fields)).toBe('new');
    expect(contactState('email', 'marianne@example.no', fields)).toBe('same');
    expect(contactState('email', 'annen@example.no', fields)).toBe('new');
  });

  it('the place: compared with the addresses they live at now', () => {
    const home = {
      street: 'Fjordgata 14',
      postal_code: '7010',
      city: 'Trondheim',
      country: null,
      moved_out_at: null
    };
    expect(placeState('Trondheim, Trøndelag, Norge', [home])).toEqual({
      state: 'same',
      now: 'Fjordgata 14, 7010 Trondheim'
    });
    expect(placeState('Myking, Hordaland, Norway', [home]).state).toBe('differs');
    expect(
      placeState('Myking', [{ ...home, moved_out_at: '2020-01-01T00:00:00.000Z' }]).state
    ).toBe('new');
  });

  it('the birthday: the day and month decide, a missing year is filled in', () => {
    const person = (d: number | null, m: number | null, y: number | null = null) => ({
      birth_day: d,
      birth_month: m,
      birth_year: y
    });
    expect(birthdayState({ day: 9, month: 1, year: null }, null)).toBe('new');
    expect(birthdayState({ day: 9, month: 1, year: null }, person(null, null))).toBe('new');
    expect(birthdayState({ day: 9, month: 1, year: null }, person(9, 1, 1980))).toBe('same');
    expect(birthdayState({ day: 9, month: 1, year: 1980 }, person(9, 1))).toBe('new');
    expect(birthdayState({ day: 9, month: 1, year: null }, person(10, 1))).toBe('differs');
    expect(birthdayState({ day: 9, month: 1, year: 1981 }, person(9, 1, 1980))).toBe('differs');
  });

  it('a job: the same group and title is there; a current one with another title clashes', () => {
    const links = [
      { link_id: 1, company_name: 'Fosen IKT', title: 'Utvikler', end_date: null },
      {
        link_id: 2,
        company_name: 'NTNU',
        title: 'Stipendiat',
        end_date: '2020-12-31T00:00:00.000Z'
      }
    ];
    expect(membershipState('Fosen IKT AS', 'utvikler', true, links).state).toBe('same');
    expect(membershipState('Fosen IKT AS', 'Prosjektleder', true, links)).toEqual({
      state: 'differs',
      link: links[0]
    });
    expect(membershipState('Fosen IKT', 'Lærling', false, links).state).toBe('new');
    expect(membershipState('NTNU', 'Postdoktor', true, links).state).toBe('new');
    expect(membershipState('NTNU', null, false, links, true).state).toBe('same');
    expect(groupKey('Elkjøp Nordic AS')).toBe(groupKey('elkjop nordic'));
  });

  it('dates: the first and last day of a month or year, and a school year from August to June', () => {
    expect(startDate({ year: 2021, month: 3 })).toBe('2021-03-01');
    expect(startDate({ year: 2016, month: null })).toBe('2016-01-01');
    expect(endDate({ year: 2020, month: 2 })).toBe('2020-02-29');
    expect(endDate({ year: 2019, month: null })).toBe('2019-12-31');
    const today = new Date('2026-12-09T12:00:00Z');
    expect(schoolDates({ start_year: 2012, end_year: 2015 }, today)).toEqual({
      start_date: '2012-08-01',
      end_date: '2015-06-30'
    });
    expect(schoolDates({ start_year: 2025, end_year: 2028 }, today).end_date).toBeNull();
  });
});

describe('family words', () => {
  it('says what the relative is to the profile’s person, in Norwegian and English', () => {
    const cases: [string, string | null][] = [
      ['Datter', 'parent:inverse'],
      ['Sønn', 'parent:inverse'],
      ['Daughter', 'parent:inverse'],
      ['Far', 'parent'],
      ['Mor', 'parent'],
      ['Mother', 'parent'],
      ['Bror', 'sibling'],
      ['Søster', 'sibling'],
      ['Stepsister', 'sibling'],
      ['Niese', 'uncle_aunt:inverse'],
      ['Nephew', 'uncle_aunt:inverse'],
      ['Tante', 'uncle_aunt'],
      ['Uncle', 'uncle_aunt'],
      ['Fetter', 'cousin'],
      ['Kusine', 'cousin'],
      ['Cousin (female)', 'cousin'],
      ['Bestemor', 'grandparent'],
      ['Grandfather', 'grandparent'],
      ['Barnebarn', 'grandparent:inverse'],
      ['Granddaughter', 'grandparent:inverse'],
      ['Ektemann', 'spouse'],
      ['Wife', 'spouse'],
      ['Gift med', 'spouse'],
      ['Married to', 'spouse'],
      ['Samboer med', 'cohabitant'],
      ['In a relationship with', 'boyfriend_girlfriend'],
      ['Kjæreste med', 'boyfriend_girlfriend'],
      ['Partner', 'partner'],
      ['Stefar', 'stepparent'],
      ['Stepdaughter', 'stepparent:inverse'],
      ['Svigerinne', 'in-law'],
      ['Svoger', 'in-law'],
      ['Svigermor', 'in-law'],
      ['Brother-in-law', 'in-law'],
      ['Mother-in-law', 'in-law'],
      ['Gudmor', 'godparent'],
      ['Familiemedlem', null],
      ['Oldefar', null],
      [null as unknown as string, null]
    ];
    for (const [word, want] of cases) {
      const choice = familyChoice(word);
      const got = choice ? (choice.inverse ? `${choice.type}:inverse` : choice.type) : null;
      expect(got, word).toBe(want);
    }
  });

  it('stores the relationship the right way round (row A, B, T: B is A’s T)', () => {
    // On Christine's profile: «Kiara — Datter» means Kiara is Christine's child, so
    // Christine is Kiara's parent.
    expect(rowFor('christine', 'kiara', familyChoice('Datter')!)).toEqual({
      contact: 'kiara',
      related: 'christine',
      type: 'parent'
    });
    // «Arne — Far»: Arne is Christine's parent.
    expect(rowFor('christine', 'arne', familyChoice('Father')!)).toEqual({
      contact: 'christine',
      related: 'arne',
      type: 'parent'
    });
    // «Nora — Niese»: Christine is Nora's aunt.
    expect(rowFor('christine', 'nora', familyChoice('Niese')!)).toEqual({
      contact: 'nora',
      related: 'christine',
      type: 'uncle_aunt'
    });
    expect(rowFor('christine', 'robert', familyChoice('Bror')!)).toEqual({
      contact: 'christine',
      related: 'robert',
      type: 'sibling'
    });
  });

  it('knows a relationship between two people either way round', () => {
    const rels = [{ a: 'kiara', b: 'christine' }];
    expect(related('christine', 'kiara', rels)).toBe(true);
    expect(related('kiara', 'christine', rels)).toBe(true);
    expect(related('christine', 'robert', rels)).toBe(false);
  });
});

describe('phone directories (1881, Gule Sider)', () => {
  const results = {
    v: 1,
    kind: 'directory',
    source: '1881',
    url: 'https://www.1881.no/?query=harald+andresen',
    query: 'harald andresen',
    hits: [
      {
        name: 'Eurosko AS',
        address: { street: 'Liegata 7', postal_code: '3717', city: 'Skien' },
        phones: []
      },
      {
        name: 'Harald Andresen',
        address: { street: 'Trongseterveien 29', postal_code: '7105', city: 'Stadsbygd' },
        phones: ['466 60 279', 'ikke et nummer'],
        url: 'https://www.1881.no/person/stadsbygd/harald-andresen_1/'
      },
      {
        name: 'Harald Andresen',
        address: { street: 'Myrveien 11 D', postal_code: 'x', city: 'Nesøya' },
        phones: ['45411380'],
        url: 'https://evil.example/'
      },
      { name: '', address: null, phones: [] }
    ]
  };

  it('reads the hits, drops what is not a number, a post code or the site’s own link', () => {
    const r = directoryFromHash(hashOf(results));
    expect(r?.source).toBe('1881');
    expect(r?.hits).toHaveLength(3);
    expect(r?.hits[1]).toEqual({
      name: 'Harald Andresen',
      address: { street: 'Trongseterveien 29', postal_code: '7105', city: 'Stadsbygd' },
      phones: ['466 60 279'],
      url: 'https://www.1881.no/person/stadsbygd/harald-andresen_1/'
    });
    expect(r?.hits[2]).toMatchObject({ address: { postal_code: null }, url: null });
    expect(directoryFromHash(hashOf({ ...results, url: 'https://evil.example/' }))).toBeNull();
    expect(directoryFromHash(hashOf({ ...results, source: 'finn' }))).toBeNull();
  });

  it('puts the hits with the searched name first, and makes a profile of one', () => {
    const r = directoryFromHash(hashOf(results))!;
    expect(hitsFor(r).map((h) => h.name)).toEqual([
      'Harald Andresen',
      'Harald Andresen',
      'Eurosko AS'
    ]);
    const p = hitProfile(r, r.hits[1]);
    expect(p).toMatchObject({
      source: '1881',
      name: 'Harald Andresen',
      url: 'https://www.1881.no/person/stadsbygd/harald-andresen_1/',
      phones: [{ value: '466 60 279', label: null }],
      address: { street: 'Trongseterveien 29', postal_code: '7105', city: 'Stadsbygd' }
    });
    expect(hitProfile(r, r.hits[2]).url).toBe(r.url);
  });

  it('knows a hit by the phone or the address of someone you have', () => {
    const hit = directoryFromHash(hashOf(results))!.hits[1];
    const none = { fields: [], addresses: [] };
    expect(hitMatch(hit, none)).toBeNull();
    expect(hitMatch(hit, { ...none, fields: [{ type: 'phone', value: '+47 46 66 02 79' }] })).toBe(
      'phone'
    );
    expect(
      hitMatch(hit, { ...none, addresses: [{ street: 'trongseterveien 29', postal_code: '7105' }] })
    ).toBe('address');
    expect(
      hitMatch(hit, { ...none, addresses: [{ street: 'Trongseterveien 29', postal_code: '7100' }] })
    ).toBeNull();
  });

  it('the address: there already, another one where they live now, or none', () => {
    const a = { street: 'Myrveien 11 D', postal_code: '1397', city: 'Nesøya' };
    const at = (street: string, moved_out_at: string | null = null) => ({
      street,
      postal_code: '1397',
      city: 'Nesøya',
      country: null,
      moved_out_at
    });
    expect(addressState(a, [])).toEqual({ state: 'new', now: null });
    expect(addressState(a, [at('Myrveien 11D')])).toEqual({ state: 'same', now: null });
    expect(addressState(a, [at('Storgata 1')])).toEqual({
      state: 'differs',
      now: 'Storgata 1, 1397 Nesøya'
    });
    expect(addressState(a, [at('Storgata 1', '2020-01-01')])).toEqual({ state: 'new', now: null });
  });
});
