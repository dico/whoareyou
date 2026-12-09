// What `Secret` has shown for now, and how much of the gifts an occasion's page shows.
//
// The level (the eye by ⋯ on an occasion, GiftPlanner), so the list can be gone through with
// the family beside you:
// - «Vis» ('show'): everything, except gifts for the household, which stay blurred.
// - «Uskarpt» ('blur'): every recipient's gifts blurred, so you see that something is there;
//   «Vis» on one shows that one. The level the first time.
// - «Skjul» ('hide'): the gifts are not there at all, and nothing can be shown one by one.
// It is kept on this device, per user (localStorage 'way2-gift-level:<user>'). «Vis» is kept only
// while it is in use: a reload right away keeps it, but a page opened more than IDLE after the
// last touch starts at «Uskarpt».
//
// What «Vis» on a Secret showed (one recipient's gifts) is only for this page visit, and never
// stored. Both give way when the tab is hidden, or after IDLE without use: what was shown is
// hidden again, and «Vis» goes back to «Uskarpt» (not to «Skjul»), so a gift for a child is
// not left readable on the screen.

import { page } from '$app/state';

export const IDLE = 3 * 60_000;

export type GiftLevel = 'show' | 'blur' | 'hide';
export const GIFT_LEVELS: readonly GiftLevel[] = ['show', 'blur', 'hide'];
/** How one recipient's gifts are shown now: as they are, blurred, or not at all. */
export type Veil = 'none' | 'blur' | 'hide';

const shown = $state<{ path: string; keys: string[] }>({ path: '', keys: [] });
const level = $state<{ user: string | null; now: GiftLevel }>({ user: null, now: 'blur' });

let timer: ReturnType<typeof setTimeout> | undefined;
let watching = false;
/** Whose level was read from the device (undefined: nobody's yet). */
let readFor: string | null | undefined;
/** When «Vis» was last written, so a touch does not write on every click. */
let savedAt = 0;

const storageKey = (user: string | null) => (user ? `way2-gift-level:${user}` : 'way2-gift-level');

/** The level as stored on this device: «Uskarpt» when there is none, or «Vis» is too old. */
export function readLevel(raw: string | null, now = Date.now()): GiftLevel {
  try {
    const saved = JSON.parse(raw ?? 'null') as { level?: unknown; at?: unknown } | null;
    if (saved?.level === 'hide') return 'hide';
    if (saved?.level === 'show' && typeof saved.at === 'number' && now - saved.at < IDLE)
      return 'show';
  } catch {
    // Not ours, or broken: the safe level.
  }
  return 'blur';
}

function save() {
  savedAt = Date.now();
  try {
    localStorage.setItem(
      storageKey(level.user),
      JSON.stringify(level.now === 'show' ? { level: 'show', at: savedAt } : { level: level.now })
    );
  } catch {
    // Private mode or full: the level holds for this visit.
  }
}

function here(): string {
  return page.url.pathname;
}

function bump() {
  clearTimeout(timer);
  if (level.now === 'show' || shown.keys.length) timer = setTimeout(hideAll, IDLE);
  if (level.now === 'show' && Date.now() - savedAt > 15_000) save();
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

/** The level now. */
export function giftLevel(): GiftLevel {
  return level.now;
}

/** The signed-in user's level, read from this device (once per user). */
export function useGiftLevel(user: string | null) {
  if (readFor === user) return;
  readFor = user;
  level.user = user;
  level.now =
    typeof localStorage === 'undefined'
      ? 'blur'
      : readLevel(localStorage.getItem(storageKey(user)));
  shown.keys = [];
  if (level.now === 'show') {
    watch();
    bump();
  }
}

/** The eye: a new level, kept on this device. What was shown one by one is hidden again. */
export function setGiftLevel(next: GiftLevel) {
  watch();
  level.now = next;
  shown.keys = [];
  save();
  bump();
}

/**
 * How a recipient's gifts are shown at the level now. `household`: a gift for someone in the
 * household, blurred also at «Vis».
 */
export function giftVeil(key: string, household: boolean): Veil {
  if (level.now === 'hide') return 'hide';
  if (level.now === 'blur' || household) return isShown(key) ? 'none' : 'blur';
  return 'none';
}

/** Whether what `key` hides is shown now («Vis» on it, on this page). */
export function isShown(key: string): boolean {
  return shown.path === here() && shown.keys.includes(key);
}

export function reveal(key: string) {
  watch();
  if (shown.path !== here()) shown.keys = [];
  shown.path = here();
  if (!shown.keys.includes(key)) shown.keys = [...shown.keys, key];
  bump();
}

/** The tab is hidden, or nobody touched it for a while: everything shown is hidden again. */
export function hideAll() {
  shown.keys = [];
  if (level.now === 'show') level.now = 'blur';
  clearTimeout(timer);
}
