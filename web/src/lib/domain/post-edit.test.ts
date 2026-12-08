import { describe, expect, it } from 'vitest';
import {
  audienceChange,
  audienceItems,
  audienceOf,
  dayOfPost,
  focusPlace,
  fromMarkup,
  linkChange,
  sameAudience,
  sameSet,
  tagsOf
} from './post-edit.ts';
import { mentionsIn, toMarkup } from './posts.ts';

describe('fromMarkup', () => {
  it('writes mentions as the composer does, and back again unchanged', () => {
    const body = 'Tur med @[p-ola:Ola] og @[p-ella:Ella Marie] i dag. @[p-ola:Ola] bar sekken.';
    const { text, mentions } = fromMarkup(body);
    expect(text).toBe('Tur med @Ola og @Ella Marie i dag. @Ola bar sekken.');
    expect(mentions).toEqual([
      { uuid: 'p-ola', name: 'Ola' },
      { uuid: 'p-ella', name: 'Ella Marie' }
    ]);
    expect(toMarkup(text, mentionsIn(text, mentions))).toBe(body);
  });

  it('leaves text without mentions as it is', () => {
    expect(fromMarkup('Bare tekst\nmed linjer')).toEqual({
      text: 'Bare tekst\nmed linjer',
      mentions: []
    });
  });
});

describe('tagsOf', () => {
  it('gives the tagged people not named in the text, by full name', () => {
    const people = [
      { uuid: 'a', first_name: 'Ola', last_name: 'Nordby' },
      { uuid: 'b', first_name: 'Mona', last_name: null }
    ];
    expect(tagsOf(people, [{ uuid: 'a', name: 'Ola' }])).toEqual([{ uuid: 'b', name: 'Mona' }]);
  });
});

describe('who sees it', () => {
  const parents = { uuid: 'c-1', name: 'Foreldre' };

  it('reads it from the post; an unknown circle counts as the family', () => {
    expect(audienceOf({ visibility: 'private', circle: null })).toEqual({ visibility: 'private' });
    expect(audienceOf({ visibility: 'circle', circle: parents })).toEqual({
      visibility: 'circle',
      circle: parents
    });
    expect(audienceOf({ visibility: 'circle', circle: null })).toEqual({ visibility: 'family' });
  });

  it('compares circles by uuid', () => {
    expect(
      sameAudience(
        { visibility: 'circle', circle: parents },
        { visibility: 'circle', circle: { ...parents } }
      )
    ).toBe(true);
    expect(sameAudience({ visibility: 'circle', circle: parents }, { visibility: 'family' })).toBe(
      false
    );
  });

  it('sends the circle only for a circle', () => {
    expect(audienceChange({ visibility: 'family' })).toEqual({ visibility: 'family' });
    expect(audienceChange({ visibility: 'circle', circle: parents })).toEqual({
      visibility: 'circle',
      circle_uuid: 'c-1'
    });
  });

  it('marks the choice in use, with the circles after a heading', () => {
    const items = audienceItems({ visibility: 'circle', circle: parents }, [parents], () => {});
    expect(items).toHaveLength(5);
    expect(items[3]).toHaveProperty('heading');
    const selected = items.flatMap((i) => ('selected' in i && i.selected ? [i.label] : []));
    expect(selected).toEqual(['Foreldre']);
  });
});

describe('dayOfPost', () => {
  const now = new Date(2026, 11, 8, 15, 0);
  it('is empty for today and the local day otherwise', () => {
    expect(dayOfPost(new Date(2026, 11, 8, 9, 30).toISOString(), now)).toBe('');
    expect(dayOfPost(new Date(2026, 10, 2, 23, 30).toISOString(), now)).toBe('2026-11-02');
  });
});

describe('linkChange', () => {
  const card = (url: string) => ({
    url,
    title: 'T',
    description: null,
    image_url: null,
    site_name: null
  });
  it('is undefined when the card is the same, else the new card or null', () => {
    expect(linkChange(card('https://a'), card('https://a'))).toBeUndefined();
    expect(linkChange(null, null)).toBeUndefined();
    expect(linkChange(card('https://a'), null)).toBeNull();
    expect(linkChange(null, card('https://b'))).toEqual(card('https://b'));
  });
});

describe('sameSet and focusPlace', () => {
  it('compares uuids in any order', () => {
    expect(sameSet(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameSet(['a'], ['a', 'b'])).toBe(false);
  });

  it('marks a loaded post in place and puts another first', () => {
    expect(focusPlace(null, [{ uuid: 'a' }])).toBe('none');
    expect(focusPlace('a', [{ uuid: 'a' }])).toBe('inList');
    expect(focusPlace('z', [{ uuid: 'a' }])).toBe('first');
  });
});
