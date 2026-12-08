// The sums behind ImageCropper, kept apart so they are tested without a canvas.
// The frame is one unit wide (it is square). A crop says how big the picture is drawn and
// where its middle is: `zoom` 1 just covers the frame, and `x`, `y` move the picture's middle
// away from the frame's middle, in frame widths.

export type Crop = { zoom: number; x: number; y: number };

/** How far in one can zoom: five times what covers the frame. */
export const MAX_ZOOM = 5;

const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);

/** The scale (frame units per source pixel) at which a w × h picture just covers the frame. */
export const coverScale = (w: number, h: number) => 1 / Math.min(w, h);

/**
 * The smallest zoom: 1 (the frame is always covered), or with `fitWhole` the zoom at which
 * the whole picture fits inside the frame (a logo with room around it).
 */
export const minZoom = (w: number, h: number, fitWhole: boolean) =>
  fitWhole ? Math.min(w, h) / Math.max(w, h) : 1;

/**
 * Keeps the zoom within bounds and the picture where it belongs: a picture bigger than the
 * frame always covers it, one smaller stays inside it.
 */
export function clampCrop(crop: Crop, w: number, h: number, fitWhole: boolean): Crop {
  const zoom = clamp(crop.zoom, minZoom(w, h, fitWhole), MAX_ZOOM);
  const scale = coverScale(w, h) * zoom;
  const roomX = Math.abs(w * scale - 1) / 2;
  const roomY = Math.abs(h * scale - 1) / 2;
  return { zoom, x: clamp(crop.x, -roomX, roomX), y: clamp(crop.y, -roomY, roomY) };
}

/** Zooms to `zoom`, keeping the point `at` (frame units from the middle) where it is. */
export function zoomCrop(
  crop: Crop,
  zoom: number,
  w: number,
  h: number,
  fitWhole: boolean,
  at = { x: 0, y: 0 }
): Crop {
  const next = clamp(zoom, minZoom(w, h, fitWhole), MAX_ZOOM);
  const k = next / crop.zoom;
  return clampCrop(
    { zoom: next, x: at.x + (crop.x - at.x) * k, y: at.y + (crop.y - at.y) * k },
    w,
    h,
    fitWhole
  );
}

/** Where the picture is drawn in a square of `size` (pixels, or CSS pixels on screen). */
export function placement(crop: Crop, w: number, h: number, size: number) {
  const scale = coverScale(w, h) * crop.zoom * size;
  const width = w * scale;
  const height = h * scale;
  return {
    left: size / 2 + crop.x * size - width / 2,
    top: size / 2 + crop.y * size - height / 2,
    width,
    height
  };
}

/**
 * The side of the finished picture: as sharp as the source allows, at most `max`, and not
 * below 256 (a small logo shown in a big frame).
 */
export function outputSide(crop: Crop, w: number, h: number, max: number): number {
  const sourcePixels = 1 / (coverScale(w, h) * crop.zoom);
  return Math.round(clamp(sourcePixels, Math.min(256, max), max));
}
