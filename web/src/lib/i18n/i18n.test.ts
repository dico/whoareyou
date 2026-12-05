import { describe, expect, it } from 'vitest';
import nb from '#locales/nb.json';
import en from '#locales/en.json';
import { escapeHtml, flatten, interpolate, placeholders } from './messages.ts';

describe('translation files', () => {
  const nbFlat = flatten(nb);
  const enFlat = flatten(en);

  it('have the same keys in every language', () => {
    expect([...enFlat.keys()].sort()).toEqual([...nbFlat.keys()].sort());
  });

  it('have the same {placeholders} in every language', () => {
    const differ = [...nbFlat].filter(
      ([key, text]) => placeholders(text).join() !== placeholders(enFlat.get(key) ?? '').join()
    );
    expect(differ.map(([key]) => key)).toEqual([]);
  });
});

describe('flatten', () => {
  it('turns nested objects into dot paths', () => {
    expect([...flatten({ a: 'x', b: { c: 'y', d: { e: 'z' } } })]).toEqual([
      ['a', 'x'],
      ['b.c', 'y'],
      ['b.d.e', 'z']
    ]);
  });
});

describe('interpolate', () => {
  it('fills placeholders, also repeated ones, and leaves unknown ones alone', () => {
    expect(interpolate('{n} av {n}, {missing}', { n: 3 })).toBe('3 av 3, {missing}');
  });

  it('does not treat object prototype names as params', () => {
    expect(interpolate('{toString}', {})).toBe('{toString}');
  });
});

describe('escapeHtml', () => {
  it('escapes the characters that matter in HTML text and attributes', () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe(
      '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;'
    );
  });
});
