// What `Secret` has shown for now: the keys revealed with «Vis», or all of them («Vis alle»).
// Only for this page visit (a new page hides it again), and never stored. It hides again when
// the tab is hidden, or after a few minutes without use, so a gift for a child is not left
// readable on the screen.

import { page } from '$app/state';

const IDLE = 3 * 60_000;

const shown = $state<{ path: string; keys: string[]; all: boolean }>({
  path: '',
  keys: [],
  all: false
});

let timer: ReturnType<typeof setTimeout> | undefined;
let watching = false;

function here(): string {
  return page.url.pathname;
}

function bump() {
  clearTimeout(timer);
  if (shown.all || shown.keys.length) timer = setTimeout(hideAll, IDLE);
}

function watch() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hideAll();
  });
  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
    addEventListener(event, bump, { capture: true, passive: true });
}

/** Whether what `key` hides is shown now. */
export function isShown(key: string): boolean {
  return shown.path === here() && (shown.all || shown.keys.includes(key));
}

/** «Vis alle» is on. */
export function allShown(): boolean {
  return shown.path === here() && shown.all;
}

export function reveal(key: string) {
  watch();
  if (shown.path !== here()) hideAll();
  shown.path = here();
  if (!shown.keys.includes(key)) shown.keys = [...shown.keys, key];
  bump();
}

export function revealAll(on: boolean) {
  watch();
  if (shown.path !== here()) hideAll();
  shown.path = here();
  shown.all = on;
  if (!on) shown.keys = [];
  bump();
}

export function hideAll() {
  shown.all = false;
  shown.keys = [];
  clearTimeout(timer);
}
