// Where to put a floating box (a Menu, a Combobox list) next to its anchor so it stays on screen.

export type Box = { top: number; left: number; width: number; height: number };
export type Viewport = { width: number; height: number };

const GAP = 4;
const MARGIN = 8;

/**
 * Below the anchor, aligned to its start or end edge; above it when there is more room
 * there; always kept MARGIN px inside the viewport.
 */
export function placeBelow(
  anchor: Box,
  floating: { width: number; height: number },
  viewport: Viewport,
  align: 'start' | 'end' = 'start'
): { top: number; left: number; maxHeight: number } {
  const below = viewport.height - (anchor.top + anchor.height) - GAP - MARGIN;
  const above = anchor.top - GAP - MARGIN;
  const flip = floating.height > below && above > below;
  const room = flip ? above : below;
  const height = Math.min(floating.height, room);
  const top = flip ? anchor.top - GAP - height : anchor.top + anchor.height + GAP;

  const preferred = align === 'end' ? anchor.left + anchor.width - floating.width : anchor.left;
  const maxLeft = viewport.width - floating.width - MARGIN;
  const left = Math.max(MARGIN, Math.min(preferred, maxLeft));

  return { top: Math.round(top), left: Math.round(left), maxHeight: Math.floor(room) };
}

/** A point (right-click), as a zero-size anchor box. */
export function pointBox(x: number, y: number): Box {
  return { top: y, left: x, width: 0, height: 0 };
}
