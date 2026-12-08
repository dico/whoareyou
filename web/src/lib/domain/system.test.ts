import { describe, expect, it } from 'vitest';
import {
  addToList,
  countryName,
  matchCountries,
  networkOf,
  splitList,
  systemTabFrom
} from './system.ts';

describe('system administration helpers', () => {
  it('reads the tab from ?tab=, households otherwise', () => {
    expect(systemTabFrom('access')).toBe('access');
    expect(systemTabFrom('email')).toBe('email');
    expect(systemTabFrom(null)).toBe('households');
    expect(systemTabFrom('nope')).toBe('households');
  });

  it('splits and adds to comma-separated lists, once', () => {
    expect(splitList(' 10.0.0.1, ,192.168.1.0/24 ,')).toEqual(['10.0.0.1', '192.168.1.0/24']);
    expect(addToList('', '84.212.10.4')).toBe('84.212.10.4');
    expect(addToList('10.0.0.1', '84.212.10.4')).toBe('10.0.0.1, 84.212.10.4');
    expect(addToList('10.0.0.1, 84.212.10.4', '84.212.10.4')).toBe('10.0.0.1, 84.212.10.4');
  });

  it('gives the /24 network of an IPv4 address, and nothing for IPv6', () => {
    expect(networkOf('84.212.10.4')).toBe('84.212.10.0/24');
    expect(networkOf('2001:db8::1')).toBeNull();
    expect(networkOf('')).toBeNull();
  });

  it('names countries in the language, and finds them by name or code', () => {
    expect(countryName('NO', 'nb-NO')).toBe('Norge');
    expect(countryName('SE', 'en-GB')).toBe('Sweden');
    expect(matchCountries('sver', [], 'nb-NO').map((c) => c.code)).toEqual(['SE']);
    expect(matchCountries('dk', [], 'nb-NO').map((c) => c.code)).toEqual(['DK']);
    expect(matchCountries('nor', ['NO'], 'nb-NO').map((c) => c.code)).not.toContain('NO');
  });
});
