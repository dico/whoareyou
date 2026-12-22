import { describe, expect, it } from 'vitest';
import { bigEnough, boxBetween, pointIn, tagName } from './photo-tags.ts';

describe('photo tag boxes', () => {
  it('are the same whichever corner the drawing starts from', () => {
    const box = { x: 0.2, y: 0.1, w: 0.3, h: 0.4 };
    expect(boxBetween({ x: 0.2, y: 0.1 }, { x: 0.5, y: 0.5 })).toEqual(box);
    expect(boxBetween({ x: 0.5, y: 0.5 }, { x: 0.2, y: 0.1 })).toEqual(box);
  });

  it('keep a pointer outside the photo at its edge', () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 };
    expect(pointIn(rect, 200, 100)).toEqual({ x: 0.5, y: 0.5 });
    expect(pointIn(rect, 0, 500)).toEqual({ x: 0, y: 1 });
  });

  it('take a tap for a corner, not a box', () => {
    expect(bigEnough({ x: 0.5, y: 0.5, w: 0.005, h: 0.004 })).toBe(false);
    expect(bigEnough({ x: 0.5, y: 0.5, w: 0.1, h: 0.1 })).toBe(true);
  });

  it('say the person’s name, or the text', () => {
    expect(
      tagName({
        person: { uuid: 'a', first_name: 'Kari', last_name: 'Nordby', avatar: null },
        label: null
      })
    ).toBe('Kari Nordby');
    expect(tagName({ person: null, label: 'Hytta' })).toBe('Hytta');
  });
});
