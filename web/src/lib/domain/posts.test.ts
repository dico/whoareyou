import { describe, expect, it } from 'vitest';
import type {
  DirectoryPerson,
  GroupMemberOverTime,
  MemoryPost,
  PostPerson,
  UpcomingItem
} from '#contracts';
import {
  dayLabel,
  dayParts,
  documentOf,
  everyoneToTag,
  fileName,
  firstUrl,
  greeting,
  groupByYear,
  headline,
  membersOn,
  mentionAt,
  mentionsIn,
  notThenText,
  parseBody,
  peopleOnPost,
  plainText,
  restOf,
  siteOf,
  soonTitle,
  sortFiles,
  suggestGroups,
  suggestPeople,
  titleOf,
  toMarkup,
  whenFrom,
  whoOn
} from './posts.ts';

const person = (first_name: string, close: boolean, last_name = 'Nordby'): PostPerson => ({
  uuid: `p-${first_name.toLowerCase()}`,
  first_name,
  last_name,
  avatar: null,
  close
});

describe('mentions', () => {
  it('reads v1 markup into text and people', () => {
    expect(parseBody('Hei @[p-ella:Ella] og @[p-jonas:Jonas Berg]!')).toEqual([
      { text: 'Hei ' },
      { uuid: 'p-ella', name: 'Ella' },
      { text: ' og ' },
      { uuid: 'p-jonas', name: 'Jonas Berg' },
      { text: '!' }
    ]);
    expect(plainText('Hei @[p-ella:Ella]')).toBe('Hei Ella');
  });

  it('writes picked people as markup, longest name first, not inside words', () => {
    const picked = [
      { uuid: 'p-ella', name: 'Ella' },
      { uuid: 'p-em', name: 'Ella Marie' }
    ];
    expect(toMarkup('@Ella Marie og @Ella, men ikke e-post@Ella', picked)).toBe(
      '@[p-em:Ella Marie] og @[p-ella:Ella], men ikke e-post@Ella'
    );
  });

  it('keeps only the people still named in the text', () => {
    const picked = [
      { uuid: 'p-ella', name: 'Ella' },
      { uuid: 'p-ola', name: 'Ola' },
      { uuid: 'p-ella', name: 'Ella' }
    ];
    expect(mentionsIn('Tur med @Ella', picked)).toEqual([{ uuid: 'p-ella', name: 'Ella' }]);
  });

  it('finds the @word before the caret', () => {
    expect(mentionAt('Tur med @Jo', 11)).toEqual({ start: 8, query: 'Jo' });
    expect(mentionAt('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionAt('kari@epost', 10)).toBeNull();
    expect(mentionAt('Tur med @Jo nå', 14)).toBeNull();
  });

  it('suggests close people first, by any name', () => {
    const p = (first_name: string, extra: Partial<DirectoryPerson> = {}) =>
      ({
        uuid: first_name,
        first_name,
        last_name: 'Berg',
        nickname: null,
        family: false,
        followed: false,
        deceased_date: null,
        ...extra
      }) as DirectoryPerson;
    const people = [p('Jonatan'), p('Jonas', { family: true }), p('Åse', { nickname: 'Jojo' })];
    expect(suggestPeople(people, 'jo').map((x) => x.first_name)).toEqual([
      'Jonas',
      'Jonatan',
      'Åse'
    ]);
    expect(suggestPeople(people, 'ber', 2)).toHaveLength(2);
  });

  it('finds someone by first and last name together, each word starting a name', () => {
    const p = (first_name: string, last_name: string) =>
      ({
        uuid: `${first_name} ${last_name}`,
        first_name,
        last_name,
        nickname: null,
        family: false,
        followed: false,
        deceased_date: null
      }) as DirectoryPerson;
    const people = [
      p('Roger', 'Karlsen'),
      p('Roger', 'Andresen'),
      p('Vigdis', 'Karlsen'),
      p('Siv-Anita', 'Strudshavn')
    ];
    const names = (q: string) => suggestPeople(people, q).map((x) => x.uuid);
    expect(names('roger k')).toEqual(['Roger Karlsen']);
    expect(names('roger karlsen')).toEqual(['Roger Karlsen']);
    expect(names('karlsen roger')).toEqual(['Roger Karlsen']);
    expect(names('siv-a')).toEqual(['Siv-Anita Strudshavn']);
    expect(names('roger x')).toEqual([]);
  });

  it('suggests whom you tag first, then home and closest family, then «Nære» and «Følg»', () => {
    const now = Date.parse('2026-12-05T12:00:00Z');
    const p = (first_name: string, extra: Partial<DirectoryPerson> = {}) =>
      ({
        uuid: first_name,
        first_name,
        last_name: 'Berg',
        nickname: null,
        family: false,
        followed: false,
        deceased_date: null,
        ...extra
      }) as DirectoryPerson;
    const tagged = (count: number, at: string) => ({ tagged_by_me: count, tagged_by_me_at: at });
    const people = [
      p('Anna'),
      p('Arne', { followed: true }),
      p('Astrid', { family: true }),
      p('Aud', { family: true, inner: true }),
      p('Ali', tagged(1, '2026-12-04T10:00:00Z')),
      p('Atle', tagged(9, '2026-11-20T10:00:00Z')),
      // As often as Atle, but long ago
      p('Asle', tagged(9, '2024-01-01T10:00:00Z')),
      // Only a later name matches: after every first name, however often she is tagged
      p('Berit', { last_name: 'Aasen', ...tagged(20, '2026-12-05T10:00:00Z') }),
      p('Ola Andreas')
    ];
    expect(suggestPeople(people, 'a', 20, now).map((x) => x.first_name)).toEqual([
      'Atle',
      'Ali',
      'Asle',
      'Aud',
      'Arne',
      'Astrid',
      'Anna',
      'Berit',
      'Ola Andreas'
    ]);
    // «@» alone: whom you tag, the newest and most often first
    expect(suggestPeople(people, '', 3, now).map((x) => x.first_name)).toEqual([
      'Berit',
      'Atle',
      'Ali'
    ]);
  });
});

describe('the composer', () => {
  it('puts everyone named or tagged on the post once, without the one it is about', () => {
    const ella = { uuid: 'p-ella', name: 'Ella' };
    const ola = { uuid: 'p-ola', name: 'Ola' };
    const leif = { uuid: 'p-leif', name: 'Leif' };
    expect(peopleOnPost([ella, ola], [ola, leif])).toEqual([ella, ola, leif]);
    expect(peopleOnPost([ella], [leif], 'p-ella')).toEqual([leif]);
  });

  it('says the day in words, with the year only when it is another', () => {
    const now = new Date(2026, 11, 5, 12);
    expect(dayLabel(null, now)).toBe('I dag');
    expect(dayLabel('2026-12-05', now)).toBe('I dag');
    expect(dayLabel('2026-12-04', now)).toBe('I går');
    expect(dayLabel('2026-11-28', now)).toBe('28. nov.');
    expect(dayLabel('2024-11-28', now)).toBe('28. november 2024');
  });

  describe('«Merk medlemmer» on the post’s day', () => {
    const always = [{ start: null, end: null }];
    const in3B = (
      first_name: string,
      extra: Partial<GroupMemberOverTime> = {}
    ): GroupMemberOverTime => ({
      uuid: first_name,
      first_name,
      last_name: null,
      avatar: null,
      birth_day: null,
      birth_month: null,
      birth_year: null,
      deceased_date: null,
      is_self: false,
      sensitive: false,
      spans: always,
      ...extra
    });
    const people = [
      in3B('Ella'),
      in3B('Kari', { is_self: true }),
      in3B('Hemmelig', { sensitive: true }),
      in3B('Leif', { deceased_date: '2019-03-01' }),
      in3B('Nora', { birth_year: 2021, birth_month: 6, birth_day: 2 }),
      in3B('Ny', { spans: [{ start: '2022-08-15', end: null }] }),
      in3B('Sluttet', { spans: [{ start: '2015-01-01', end: '2019-12-31' }] }),
      in3B('Gammel', { spans: [{ start: '2000-01-01', end: '2005-06-30' }] })
    ];
    const names = (list: readonly { first_name: string }[]) => list.map((p) => p.first_name);

    it('lists today’s members and those in it then, and tags those who were in it and alive', () => {
      const members = membersOn(people, '2018-05-17', '2026-12-08');
      expect(names(members)).toEqual(['Ella', 'Hemmelig', 'Leif', 'Nora', 'Ny', 'Sluttet']);
      expect(names(everyoneToTag(members))).toEqual(['Ella', 'Leif', 'Sluttet']);
      const why = Object.fromEntries(members.map((m) => [m.first_name, notThenText(m.notThen)]));
      expect(why).toMatchObject({ Ella: '', Leif: '', Nora: 'født 2021', Ny: 'fra 2022' });
    });

    it('follows the day: someone who died before it is marked, not tagged', () => {
      const members = membersOn(people, '2026-12-08');
      expect(names(members)).toEqual(['Ella', 'Hemmelig', 'Leif', 'Nora', 'Ny']);
      expect(names(everyoneToTag(members))).toEqual(['Ella', 'Nora', 'Ny']);
      expect(notThenText(members.find((m) => m.first_name === 'Leif')!.notThen)).toBe('† 2019');
    });

    it('takes the birthday into account within the year it was', () => {
      const members = membersOn(people, '2021-06-01', '2026-12-08');
      expect(notThenText(members.find((m) => m.first_name === 'Nora')!.notThen)).toBe('født 2021');
      expect(
        membersOn(people, '2021-06-02', '2026-12-08').find((m) => m.first_name === 'Nora')!.notThen
      ).toBeNull();
    });
  });
});

describe('documents', () => {
  const file = (name: string, type: string, size = 10) =>
    new File([new Uint8Array(size)], name, { type });

  it('sorts files into photos, documents and what cannot go on a post', () => {
    const photo = file('IMG_1.jpg', 'image/jpeg');
    const film = file('klipp.mov', 'video/quicktime');
    const pdf = file('Innkalling.PDF', 'application/pdf');
    const sheet = file('liste.xlsx', '');
    const empty = file('tom.pdf', 'application/pdf', 0);
    const zip = file('alt.zip', 'application/zip');
    const sorted = sortFiles([photo, film, pdf, sheet, empty, zip]);
    expect(sorted.photos).toEqual([photo, film]);
    expect(sorted.documents).toEqual([pdf, sheet]);
    expect(sorted.refused).toEqual([empty, zip]);
  });

  it('names a document by its original name, with the kind in capitals', () => {
    expect(fileName({ file_path: '/uploads/x/a1b2.pdf', original_name: 'Innkalling.pdf' })).toBe(
      'Innkalling.pdf'
    );
    expect(fileName({ file_path: '/uploads/x/a1b2.csv', original_name: null })).toBe('a1b2.csv');
    expect(documentOf('Innkalling.pdf')).toEqual({ ext: 'PDF', kind: 'text' });
    expect(documentOf('liste.CSV')).toEqual({ ext: 'CSV', kind: 'sheet' });
    expect(documentOf('notat')).toEqual({ ext: '', kind: 'file' });
  });
});

describe('links', () => {
  it('finds the first web address, without the punctuation after it', () => {
    expect(firstUrl('Se https://nrk.no/sport/a-1.123, og så')).toBe('https://nrk.no/sport/a-1.123');
    expect(firstUrl('(les http://example.com/side)')).toBe('http://example.com/side');
    expect(firstUrl('https://en.wikipedia.org/wiki/Oslo_(by).')).toBe(
      'https://en.wikipedia.org/wiki/Oslo_(by)'
    );
    expect(firstUrl('første https://a.no så https://b.no')).toBe('https://a.no');
    expect(firstUrl('ingen lenke her, bare www.nrk.no')).toBeNull();
    expect(firstUrl('https://')).toBeNull();
  });

  it('names the site, or its host without www', () => {
    expect(siteOf({ url: 'https://www.nrk.no/x', site_name: 'NRK' })).toBe('NRK');
    expect(siteOf({ url: 'https://www.nrk.no/x', site_name: null })).toBe('nrk.no');
  });
});

describe('headline', () => {
  const kari = { uuid: 'p-kari', name: 'Kari Nordby', avatar: null };

  it('says «med» for close people and «nevnte» for others', () => {
    expect(headline({ author: kari, about: null, people: [person('Jonas', true)] })).toMatchObject({
      author: 'Kari',
      joiner: 'with'
    });
    expect(
      headline({ author: kari, about: null, people: [person('Marte', false, 'Haugen')] })
    ).toMatchObject({ joiner: 'mentioned' });
  });

  it('says «om» for a post about someone, with the others after', () => {
    const h = headline({
      author: kari,
      about: person('Kjetil', false, 'Ås'),
      people: [person('Ella', true)]
    });
    expect(h.joiner).toBe('about');
    expect(h.people.map((p) => p.first_name)).toEqual(['Kjetil', 'Ella']);
  });

  it('gives a guest their full name, and nothing to join without people', () => {
    expect(
      headline({
        author: { uuid: null, name: 'Bestemor Guri', avatar: null },
        about: null,
        people: []
      })
    ).toEqual({ author: 'Bestemor Guri', joiner: null, people: [], groups: [] });
  });

  it('names a tagged group with «med», as a group and not its members', () => {
    const fosen = { uuid: 'g-fosen', name: 'FOSEN UTVIKLING AS', type: 'company', logo: null };
    expect(headline({ author: kari, about: null, people: [], groups: [fosen] })).toEqual({
      author: 'Kari',
      joiner: 'with',
      people: [],
      groups: [fosen]
    });
  });
});

describe('suggestGroups', () => {
  const groups = [
    { uuid: 'a', name: 'Fosen Utvikling AS', type: 'company', is_followed: false },
    { uuid: 'b', name: 'Fotballaget', type: 'team', is_followed: true },
    { uuid: 'c', name: 'Indre Fosen kommune', type: 'company', is_followed: false }
  ];

  it('finds groups by any word of the name, followed first, and none for a bare @', () => {
    expect(suggestGroups(groups, 'fo').map((g) => g.uuid)).toEqual(['b', 'a', 'c']);
    expect(suggestGroups(groups, 'fosen').map((g) => g.uuid)).toEqual(['a', 'c']);
    expect(suggestGroups(groups, '')).toEqual([]);
  });
});

describe('memories', () => {
  it('takes the first sentence as the title, and the rest after it', () => {
    const body = 'Første skitur med @[p-jonas:Jonas]. Han falt elleve ganger.';
    expect(titleOf(body)).toBe('Første skitur med Jonas');
    expect(titleOf('Hva nå?')).toBe('Hva nå?');
    expect(titleOf('Vent litt...')).toBe('Vent litt...');
    expect(restOf(body)).toBe('Han falt elleve ganger.');
    expect(titleOf('   ')).toBeNull();
    expect(titleOf('a'.repeat(100))?.endsWith('…')).toBe(true);
  });

  it('groups the three newest years, the rest as «og eldre»', () => {
    const post = (year: number) =>
      ({ post_date: `${year}-12-05T11:00:00.000Z`, years_ago: 2026 - year }) as MemoryPost;
    const groups = groupByYear([2025, 2025, 2024, 2023, 2022, 2019].map(post));
    expect(groups.map((g) => [g.year, g.older, g.posts.length])).toEqual([
      [2025, false, 2],
      [2024, false, 1],
      [2023, false, 1],
      [2022, true, 2]
    ]);
    expect(groups[0]?.ago).toBe(1);
  });
});

describe('whoOn', () => {
  const me = person('Kari', true);
  const jonas = person('Jonas', true);
  const base = { about: null, people: [jonas, me], author: null };

  it('leaves you out of the people and says you are on it', () => {
    expect(whoOn(base, me.uuid)).toEqual({ people: [jonas], you: true });
  });

  it('counts you in when you wrote it', () => {
    const post = {
      ...base,
      people: [jonas],
      author: { uuid: me.uuid, name: 'Kari', avatar: null }
    };
    expect(whoOn(post, me.uuid).you).toBe(true);
    expect(whoOn(post, null).you).toBe(false);
  });
});

describe('«Snart»', () => {
  const now = new Date(2026, 11, 3, 15);

  it('says when in words', () => {
    expect(whenFrom('2026-12-03', now)).toBe('i dag');
    expect(whenFrom('2026-12-04', now)).toBe('i morgen');
    expect(whenFrom('2026-12-05', now)).toBe('på lørdag');
    expect(whenFrom('2026-12-12', now)).toBe('om 9 dager');
    expect(whenFrom('2026-12-02', now)).toBe('i går');
    expect(whenFrom('2026-11-28', now)).toBe('for 5 dager siden');
    expect(dayParts('2026-12-05')).toEqual({ day: 5, month: 'des' });
  });

  it('names the occasion', () => {
    const ingrid = { uuid: 'i', first_name: 'Ingrid', last_name: null, avatar: null };
    const birthday: UpcomingItem = {
      kind: 'birthday',
      date: '2026-12-05',
      person: ingrid,
      age: 7,
      context: null,
      gift: 'bought'
    };
    const before = new Date(2026, 11, 3);
    const after = new Date(2026, 11, 8);
    expect(soonTitle(birthday, before)).toBe('Ingrid fyller 7');
    expect(soonTitle({ ...birthday, age: null }, before)).toBe('Ingrid har bursdag');
    expect(soonTitle(birthday, after)).toBe('Ingrid fylte 7');
    expect(soonTitle({ ...birthday, age: null }, after)).toBe('Ingrid hadde bursdag');
    expect(
      soonTitle({
        kind: 'anniversary',
        date: '2026-12-15',
        person: { ...ingrid, first_name: 'Ola' },
        with: { uuid: 'k', first_name: 'Kari', last_name: null },
        years: 16,
        event_type: 'married'
      })
    ).toBe('Ola og Kari, 16 år');
  });

  it('greets by the time of day', () => {
    expect(greeting('Kari', now)).toBe('God ettermiddag, Kari');
    expect(greeting('Kari', new Date(2026, 11, 3, 7))).toBe('God morgen, Kari');
    expect(greeting('', new Date(2026, 11, 3, 20))).toBe('God kveld');
  });
});
