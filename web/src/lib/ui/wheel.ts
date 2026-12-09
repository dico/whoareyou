// What a wheel event over a work surface (the family tree) means. A mouse wheel zooms, two
// fingers on a trackpad move the drawing, and a pinch (which browsers send as a wheel event
// with Ctrl) zooms. Browsers do not say which device sent it, so this guesses from the event.

export type WheelLike = Pick<
  WheelEvent,
  'deltaMode' | 'deltaX' | 'deltaY' | 'ctrlKey' | 'shiftKey'
> & {
  /** Chrome's and Safari's old wheelDeltaY: -3 × deltaY for a trackpad there. */
  readonly wheelDeltaY?: number;
};

/** How long after a trackpad-looking event the rest of the same swipe still counts as one. */
export const SWIPE_MS = 150;

/** A wheel notch is about 100 pixels; a trackpad sends many small, often fractional, steps. */
const SMALL_STEP = 50;

/**
 * 'zoom' or 'pan'. `swiping`: an event a moment ago looked like a trackpad, since a swipe
 * straight up or down also has events a wheel could have sent.
 */
export function wheelIntent(e: WheelLike, swiping = false): 'zoom' | 'pan' {
  // A pinch, or Ctrl + wheel
  if (e.ctrlKey) return 'zoom';
  // Shift + wheel moves sideways, as in other apps
  if (e.shiftKey) return 'pan';
  // In lines or pages: a wheel with notches (Firefox)
  if (e.deltaMode !== 0) return 'zoom';
  // Fingers move sideways too; a wheel only up and down (a tilt wheel: sideways, so move)
  if (e.deltaX !== 0) return 'pan';
  if (!Number.isInteger(e.deltaY) && Math.abs(e.deltaY) < SMALL_STEP) return 'pan';
  if (e.wheelDeltaY && e.wheelDeltaY === -3 * e.deltaY) return 'pan';
  return swiping ? 'pan' : 'zoom';
}
