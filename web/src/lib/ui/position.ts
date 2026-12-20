// Where to put a floating box (a Menu, a Combobox list) next to its anchor so it stays on screen.

export type Box = { top: number; left: number; width: number; height: number };
export type Viewport = { width: number; height: number };

const GAP = 4;
const MARGIN = 8;

/**
 * Below the anchor, aligned to its start or end edge; above it when there is more room
 * there; always kept MARGIN px inside the viewport.
 */
export type Side = 'below' | 'above';

export function placeBelow(
  anchor: Box,
  floating: { width: number; height: number },
  viewport: Viewport,
  align: 'start' | 'end' = 'start',
  /** Keep to this side (a list that grows and shrinks as you type must not jump). */
  side?: Side
): { top: number; left: number; maxHeight: number } {
  const below = viewport.height - (anchor.top + anchor.height) - GAP - MARGIN;
  const above = anchor.top - GAP - MARGIN;
  const flip = side ? side === 'above' : floating.height > below && above > below;
  const room = flip ? above : below;
  const height = Math.min(floating.height, room);
  const top = flip ? anchor.top - GAP - height : anchor.top + anchor.height + GAP;

  const preferred = align === 'end' ? anchor.left + anchor.width - floating.width : anchor.left;
  const maxLeft = viewport.width - floating.width - MARGIN;
  const left = Math.max(MARGIN, Math.min(preferred, maxLeft));

  return { top: Math.round(top), left: Math.round(left), maxHeight: Math.floor(room) };
}

/**
 * The part of the page that can be seen, in the coordinates getBoundingClientRect and
 * position: fixed use. On a phone with the keyboard up that is only what is above the keyboard
 * (window.visualViewport), while innerHeight still counts what is behind it.
 */
export function visibleArea(): Box {
  const view = window.visualViewport;
  return view
    ? { top: view.offsetTop, left: view.offsetLeft, width: view.width, height: view.height }
    : { top: 0, left: 0, width: innerWidth, height: innerHeight };
}

/**
 * placeBelow inside the visible part of the page: next to `anchor`, kept above the keyboard.
 * Above the anchor when there is not room enough below it and more room there.
 */
export function placeInView(
  anchor: Box,
  floating: { width: number; height: number },
  area: Box = visibleArea(),
  side?: Side
): { top: number; left: number; maxHeight: number } {
  // Field by field: a DOMRect's fields are getters, and `{ ...rect }` copies none of them.
  const at = placeBelow(
    {
      top: anchor.top - area.top,
      left: anchor.left - area.left,
      width: anchor.width,
      height: anchor.height
    },
    floating,
    area,
    'start',
    side
  );
  return { ...at, top: at.top + area.top, left: at.left + area.left };
}

/** A point (right-click), as a zero-size anchor box. */
export function pointBox(x: number, y: number): Box {
  return { top: y, left: x, width: 0, height: 0 };
}
