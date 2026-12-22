import { describe, expect, it } from 'vitest';
import {
  describeNotification,
  englishOrdinal,
  groupByDay,
  notificationTarget,
  overridesByPerson,
  scopeLabel,
  scopeShort,
  typeLabel
} from './notifications.ts';

const n = (type: string, title: string, body: string | null = null) => ({ type, title, body });

describe('describeNotification', () => {
  it('puts each type into words', () => {
    expect(describeNotification(n('birthday', 'Ola Nordby', 'u1')).text).toBe(
      'Gratulér Ola Nordby med dagen!'
    );
    expect(describeNotification(n('birthday', 'Veronica', 'u1|35')).text).toBe(
      'Gratulér Veronica med 35-årsdagen!'
    );
    expect(describeNotification(n('anniversary', 'Ola', 'u1|married|12')).text).toBe(
      'Ola har bryllupsdag – 12 år'
    );
    expect(describeNotification(n('anniversary', 'Ola', 'u1|Seiltur|1')).text).toBe(
      'Ola: Seiltur for 1 år siden'
    );
    expect(describeNotification(n('memory', '5', '3|/uploads/t.webp|p1'))).toMatchObject({
      text: '3 minner fra 5 år siden',
      thumb: '/uploads/t.webp'
    });
    expect(describeNotification(n('family_post', 'Kari', 'p1||Første snøen')).text).toBe(
      'Kari: Første snøen'
    );
    expect(describeNotification(n('family_post', 'Kari', 'p1||')).text).toBe(
      'Kari la ut et innlegg'
    );
    expect(describeNotification(n('family_comment', 'Kari', 'p1|Så fint!')).text).toBe(
      'Kari kommenterte: Så fint!'
    );
    expect(describeNotification(n('reminder', 'Ring tannlegen', '')).text).toBe('Ring tannlegen');
  });

  it('puts a security alert into words, with the country by name', () => {
    expect(
      describeNotification(
        n(
          'security',
          'new_country',
          JSON.stringify({ target: 'Kari', country: 'SE', ip: '198.51.100.7' })
        )
      ).text
    ).toBe(
      'Sikkerhet: Kari logget inn fra Sverige (198.51.100.7), et land kontoen ikke har brukt før'
    );
    expect(
      describeNotification(
        n('security', 'api_token', JSON.stringify({ who: 'Ola', name: 'Agent' }))
      ).text
    ).toBe('Sikkerhet: Ola lagde en ny AI-nøkkel, «Agent»');
    expect(describeNotification(n('security', 'large_export', '{"who":"Ola","full":1}')).text).toBe(
      'Sikkerhet: Ola lastet ned alle husstandens data, med bilder'
    );
    const reads = (body: string) => describeNotification(n('security', 'many_reads', body)).text;
    expect(reads('{"who":"Kari","by":"account","count":1200}')).toBe(
      'Sikkerhet: Kari gjorde 1200 oppslag den siste timen'
    );
    expect(reads('{"who":"Travel","count":1200}')).toBe(
      'Sikkerhet: AI-nøkkelen «Travel» gjorde 1200 oppslag den siste timen'
    );
    expect(describeNotification(n('security', 'something_new', 'not json')).text).toBe(
      'Sikkerhetsvarsel'
    );
  });

  it('has no picture when the post has none', () => {
    expect(describeNotification(n('family_post', 'Kari', 'p1||Hei')).thumb).toBeNull();
  });

  it('says the English age as an ordinal (a happy 35th birthday)', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 35, 101, 111].map(englishOrdinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '35th',
      '101st',
      '111th'
    ]);
  });
});

describe('notificationTarget', () => {
  it('splits the path from the query', () => {
    expect(notificationTarget('/contacts/u1?post=p1')).toEqual({
      path: '/contacts/u1',
      search: '?post=p1'
    });
    expect(notificationTarget('/memories')).toEqual({ path: '/memories', search: '' });
  });

  it('leads nowhere outside the app', () => {
    expect(notificationTarget('https://example.com/x')).toBeNull();
    expect(notificationTarget('//example.com/x')).toBeNull();
    expect(notificationTarget(null)).toBeNull();
  });
});

describe('groupByDay', () => {
  it('groups by local day, newest first, and leaves out empty groups', () => {
    const now = new Date('2026-12-05T12:00:00+01:00');
    const items = [
      { id: 1, created_at: '2026-12-05T08:00:00+01:00' },
      { id: 2, created_at: '2026-12-03T08:00:00+01:00' },
      { id: 3, created_at: '2026-12-05T02:30:00+01:00' }
    ];
    expect(groupByDay(items, now)).toEqual([
      { day: 'today', items: [items[0], items[2]] },
      { day: 'earlier', items: [items[1]] }
    ]);
  });
});

describe('typeLabel and scopeLabel', () => {
  it('use v1’s words, and «Nære» for favorites', () => {
    expect(typeLabel('family_post')).toBe('Nytt innlegg');
    expect(typeLabel('birthday')).toBe('Bursdag');
    expect(typeLabel('something_new')).toBe('something_new');
    expect(scopeLabel('favorites')).toBe('Nære – familie og de du følger');
    expect(scopeShort('favorites')).toBe('Nære');
    expect(scopeShort('none')).toBe('av');
  });
});

describe('overridesByPerson', () => {
  it('gives one entry per person, by name', () => {
    const o = (id: number, uuid: string, first_name: string, type: string) => ({
      id,
      type,
      mode: 'never' as const,
      contact_uuid: uuid,
      first_name,
      last_name: 'Nordby',
      avatar: null
    });
    const people = overridesByPerson([
      o(1, 'p-ola', 'Ola', 'birthday'),
      o(2, 'p-ella', 'Ella', 'family_post'),
      o(3, 'p-ola', 'Ola', 'family_post')
    ]);
    expect(people.map((p) => [p.name, p.list.map((x) => x.id)])).toEqual([
      ['Ella Nordby', [2]],
      ['Ola Nordby', [1, 3]]
    ]);
  });
});
