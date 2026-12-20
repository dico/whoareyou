import { describe, expect, it } from 'vitest';
import { hueFor, initials } from './avatar.ts';
import { formatFileSize } from './format.ts';
import { placeBelow, placeInView, pointBox } from './position.ts';
import { wheelIntent } from './wheel.ts';

describe('wheelIntent', () => {
  const wheel = (over: Partial<Parameters<typeof wheelIntent>[0]> = {}) => ({
    deltaMode: 0,
    deltaX: 0,
    deltaY: 100,
    ctrlKey: false,
    shiftKey: false,
    ...over
  });

  it('zooms for a mouse wheel and a pinch', () => {
    expect(wheelIntent(wheel())).toBe('zoom');
    expect(wheelIntent(wheel({ deltaMode: 1, deltaY: 3 }))).toBe('zoom');
    expect(wheelIntent(wheel({ deltaY: -120, wheelDeltaY: 120 }))).toBe('zoom');
    expect(wheelIntent(wheel({ ctrlKey: true, deltaX: 2, deltaY: 1.5 }))).toBe('zoom');
  });

  it('moves for two fingers on a trackpad, Shift + wheel, and the rest of a swipe', () => {
    expect(wheelIntent(wheel({ deltaX: 3, deltaY: 12 }))).toBe('pan');
    expect(wheelIntent(wheel({ deltaY: 4.5 }))).toBe('pan');
    expect(wheelIntent(wheel({ deltaY: 4, wheelDeltaY: -12 }))).toBe('pan');
    expect(wheelIntent(wheel({ shiftKey: true }))).toBe('pan');
    expect(wheelIntent(wheel({ deltaY: 8 }), true)).toBe('pan');
  });
});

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

describe('placeInView', () => {
  // A phone with the keyboard up: 844 tall, but only the top 464 can be seen, and the page
  // is pushed 100 up to keep the caret in view
  const view = { top: 100, left: 0, width: 390, height: 464 };
  const list = { width: 300, height: 264 };

  it('goes under the caret when it fits above the keyboard', () => {
    const caret = { top: 200, left: 40, width: 0, height: 24 };
    expect(placeInView(caret, list, view)).toEqual({ top: 228, left: 40, maxHeight: 328 });
  });

  it('goes over the caret when the keyboard leaves too little room under it', () => {
    const caret = { top: 450, left: 40, width: 0, height: 24 };
    const at = placeInView(caret, list, view);
    expect(at).toEqual({ top: 450 - 4 - 264, left: 40, maxHeight: 338 });
    expect(at.top).toBeGreaterThanOrEqual(view.top);
  });

  it('keeps to the side it is given, even when the list would fit on the other', () => {
    const caret = { top: 450, left: 40, width: 0, height: 24 };
    const short = { width: 300, height: 60 };
    // 60 fits under the caret, but a list opened above stays above as it shrinks.
    expect(placeInView(caret, short, view).top).toBe(478);
    expect(placeInView(caret, short, view, 'above').top).toBe(450 - 4 - 60);
  });

  it('reads an anchor whose fields are getters, as a DOMRect', () => {
    class Rect {
      get top() {
        return 200;
      }
      get left() {
        return 40;
      }
      get width() {
        return 0;
      }
      get height() {
        return 24;
      }
    }
    expect(placeInView(new Rect(), list, view)).toEqual({ top: 228, left: 40, maxHeight: 328 });
  });
});

describe('formatFileSize', () => {
  it('counts in steps of 1024, with one decimal from megabytes', () => {
    expect(formatFileSize(340 * 1024)).toMatch(/^340\skB$/);
    expect(formatFileSize(1.2 * 1024 * 1024)).toMatch(/^1,2\sMB$/);
    expect(formatFileSize(3 * 1024 ** 3)).toMatch(/^3\sGB$/);
  });
});
