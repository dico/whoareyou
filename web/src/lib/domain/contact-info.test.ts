import { describe, expect, it } from 'vitest';
import { detectFieldType, fieldHref, fieldText, fieldValue } from './contact-info.ts';

describe('what a pasted text is', () => {
  it.each([
    ['marte@haugen.no', 'email'],
    ['mailto:marte@haugen.no', 'email'],
    ['912 34 567', 'phone'],
    ['+47 912 34 567', 'phone'],
    ['tel:91234567', 'phone'],
    ['https://www.facebook.com/marte.haugen', 'facebook'],
    ['facebook.com/marte.haugen', 'facebook'],
    ['https://m.facebook.com/profile.php?id=1000', 'facebook'],
    ['fb.me/marte', 'facebook'],
    ['https://www.instagram.com/marte/', 'instagram'],
    ['https://no.linkedin.com/in/marte-haugen', 'linkedin'],
    ['https://twitter.com/marte', 'x'],
    ['x.com/marte', 'x'],
    ['https://youtu.be/abc', 'youtube'],
    ['https://www.tiktok.com/@marte', 'tiktok'],
    ['haugen.no', 'website'],
    ['https://lilleby.kommune.no/skole', 'website']
  ])('%s is %s', (text, type) => {
    expect(detectFieldType(text)).toBe(type);
  });

  it.each(['', '  ', 'Marte', '12', 'ring etter jul'])('«%s» cannot be told', (text) => {
    expect(detectFieldType(text)).toBeNull();
  });
});

describe('storing and showing a field', () => {
  it('a link gets https://; mailto: and tel: are taken off', () => {
    expect(fieldValue('facebook', 'facebook.com/marte')).toBe('https://facebook.com/marte');
    expect(fieldValue('website', 'https://haugen.no')).toBe('https://haugen.no');
    expect(fieldValue('email', 'mailto:marte@haugen.no')).toBe('marte@haugen.no');
    expect(fieldValue('phone', 'tel:912 34 567')).toBe('912 34 567');
  });

  it('opens a phone, a mail, a link, or a user name on its network', () => {
    expect(fieldHref({ type: 'phone', value: '912 34 567', protocol: 'tel:' })).toBe(
      'tel:91234567'
    );
    expect(fieldHref({ type: 'email', value: 'm@h.no', protocol: 'mailto:' })).toBe(
      'mailto:m@h.no'
    );
    expect(fieldHref({ type: 'facebook', value: 'https://facebook.com/m', protocol: null })).toBe(
      'https://facebook.com/m'
    );
    expect(
      fieldHref({ type: 'instagram', value: '@marte', protocol: 'https://instagram.com/' })
    ).toBe('https://instagram.com/marte');
    expect(fieldHref({ type: 'other', value: 'noe', protocol: null })).toBeNull();
  });

  it('a link reads without https:// and www.', () => {
    expect(fieldText({ type: 'facebook', value: 'https://www.facebook.com/marte/' })).toBe(
      'facebook.com/marte'
    );
    expect(fieldText({ type: 'phone', value: '912 34 567' })).toBe('912 34 567');
  });
});
