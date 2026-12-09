// Where a place in a textarea's text is on the screen (the caret, the «@» of a mention).
// A textarea cannot say, so its text and box are copied into a hidden div and a marker there
// is measured: the usual way, as in the textarea-caret package.
import type { Box } from './position.ts';

const COPIED = [
  'boxSizing',
  'width',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'fontFamily',
  'lineHeight',
  'textAlign',
  'textTransform',
  'textIndent',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
  'overflowWrap',
  'wordBreak'
] as const;

/** The line at `at` in the textarea, as a zero-width box in viewport (client) coordinates. */
export function caretBox(area: HTMLTextAreaElement, at: number): Box {
  const style = getComputedStyle(area);
  const mirror = document.createElement('div');
  for (const key of COPIED) mirror.style[key] = style[key];
  Object.assign(mirror.style, {
    position: 'absolute',
    top: '0',
    left: '-9999px',
    height: 'auto',
    overflow: 'hidden',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap'
  });
  mirror.textContent = area.value.slice(0, at);
  const marker = document.createElement('span');
  marker.textContent = '​';
  mirror.append(marker);
  document.body.append(mirror);

  const rect = area.getBoundingClientRect();
  const line = parseFloat(style.lineHeight) || marker.offsetHeight;
  const box: Box = {
    top:
      rect.top +
      area.clientTop +
      marker.offsetTop -
      (line - marker.offsetHeight) / 2 -
      area.scrollTop,
    left: rect.left + area.clientLeft + marker.offsetLeft - area.scrollLeft,
    width: 0,
    height: line
  };
  mirror.remove();
  return box;
}
