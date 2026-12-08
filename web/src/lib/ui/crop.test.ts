import { describe, expect, it } from 'vitest';
import { clampCrop, minZoom, outputSide, placement, zoomCrop } from './crop.ts';

describe('crop', () => {
  it('covers the frame at zoom 1, and fits a wide logo whole when asked', () => {
    // 400 × 200: at zoom 1 it is two frames wide and one high
    expect(placement({ zoom: 1, x: 0, y: 0 }, 400, 200, 100)).toEqual({
      left: -50,
      top: 0,
      width: 200,
      height: 100
    });
    expect(minZoom(400, 200, false)).toBe(1);
    expect(minZoom(400, 200, true)).toBe(0.5);
  });

  it('never leaves part of the frame empty when covering, and keeps a small picture inside', () => {
    expect(clampCrop({ zoom: 1, x: 3, y: 3 }, 400, 200, false)).toEqual({ zoom: 1, x: 0.5, y: 0 });
    expect(clampCrop({ zoom: 0.5, x: 3, y: -3 }, 400, 200, true)).toEqual({
      zoom: 0.5,
      x: 0,
      y: -0.25
    });
    expect(clampCrop({ zoom: 0.1, x: 0, y: 0 }, 400, 200, false).zoom).toBe(1);
  });

  it('zooms around the point under the fingers', () => {
    const crop = zoomCrop({ zoom: 1, x: 0, y: 0 }, 2, 200, 200, false, { x: 0.5, y: 0.5 });
    expect(crop).toEqual({ zoom: 2, x: -0.5, y: -0.5 });
  });

  it('makes the finished picture as sharp as the source allows', () => {
    expect(outputSide({ zoom: 1, x: 0, y: 0 }, 3000, 2000, 1024)).toBe(1024);
    expect(outputSide({ zoom: 2, x: 0, y: 0 }, 600, 600, 1024)).toBe(300);
    expect(outputSide({ zoom: 1, x: 0, y: 0 }, 64, 64, 1024)).toBe(256);
  });
});
