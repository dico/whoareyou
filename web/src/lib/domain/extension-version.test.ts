import { describe, expect, it } from 'vitest';
import { compareVersions, isOutdated } from './extension-version.ts';

describe('compareVersions', () => {
  it('compares part by part, as numbers', () => {
    expect(compareVersions('1.1.0', '1.2.0')).toBeLessThan(0);
    expect(compareVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('2', '1.99.99')).toBeGreaterThan(0);
  });
});

describe('isOutdated', () => {
  it('is only an older installed version', () => {
    expect(isOutdated('1.1.0', '1.2.0')).toBe(true);
    expect(isOutdated('1.2.0', '1.2.0')).toBe(false);
    // The owner's own, loaded from the repo, can be ahead of the one on offer
    expect(isOutdated('1.3.0', '1.2.0')).toBe(false);
    // No extension, or nothing on offer: nothing to say
    expect(isOutdated(null, '1.2.0')).toBe(false);
    expect(isOutdated('1.1.0', undefined)).toBe(false);
  });
});
