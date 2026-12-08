import { describe, expect, it } from 'vitest';
import { hueFor, initials } from './avatar.ts';
import { formatFileSize } from './format.ts';
import { placeBelow, pointBox } from './position.ts';

describe('initials', () => {
  it('takes the first letter of the first and last name', () => {
    expect(initials('Kari Nordby')).toBe('KN');
    expect(initials('  ola  van der berg ')).toBe('OB');
    expect(initials('Åse')).toBe('Å');
    expect(initials('')).toBe('?');
  });
});

describe('hueFor', () => {
  it('gives the same hue for the same name, within 0–359', () => {
    expect(hueFor('Jonas Berg')).toBe(hueFor('Jonas Berg'));
    for (const name of ['A', 'Kari Nordby', 'Øystein', '']) {
      expect(hueFor(name)).toBeGreaterThanOrEqual(0);
      expect(hueFor(name)).toBeLessThan(360);
    }
  });
});

describe('placeBelow', () => {
  const viewport = { width: 400, height: 800 };
  const menu = { width: 200, height: 300 };

  it('goes below the anchor, aligned to its start', () => {
    const anchor = { top: 100, left: 50, width: 40, height: 40 };
    expect(placeBelow(anchor, menu, viewport)).toEqual({ top: 144, left: 50, maxHeight: 648 });
  });

  it('aligns to the end edge when asked', () => {
    const anchor = { top: 100, left: 300, width: 40, height: 40 };
    expect(placeBelow(anchor, menu, viewport, 'end').left).toBe(140);
  });

  it('flips above when there is more room there', () => {
    const anchor = { top: 700, left: 50, width: 40, height: 40 };
    const place = placeBelow(anchor, menu, viewport);
    expect(place.top).toBe(700 - 4 - 300);
    expect(place.maxHeight).toBe(688);
  });

  it('stays inside the viewport', () => {
    expect(placeBelow(pointBox(390, 10), menu, viewport).left).toBe(192);
    expect(placeBelow(pointBox(-20, 10), menu, viewport).left).toBe(8);
  });
});

describe('formatFileSize', () => {
  it('counts in steps of 1024, with one decimal from megabytes', () => {
    expect(formatFileSize(340 * 1024)).toMatch(/^340\skB$/);
    expect(formatFileSize(1.2 * 1024 * 1024)).toMatch(/^1,2\sMB$/);
    expect(formatFileSize(3 * 1024 ** 3)).toMatch(/^3\sGB$/);
  });
});
