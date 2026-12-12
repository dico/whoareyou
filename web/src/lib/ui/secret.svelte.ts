// What `Secret` has shown for now, and how much of the gifts an occasion's page shows.
//
// The level (the eye by ⋯ on an occasion, GiftPlanner) is only about the secrets: gifts for
// someone in the household (Innstillinger → Husstand) and ideas kept private. Everyone else's
// gifts always show. The owner's decision, with its why: docs/gifts.md («Blurring»). Never
// widen it to other recipients.
// - «Vis» ('show'): the secrets show as well.
// - «Uskarpt» ('blur'): the secrets are blurred with a «Vis» each. The level the first time.
// - «Skjul» ('hide'): the secrets are not there at all, and cannot be shown one by one.
// The eye goes round them: Vis → Uskarpt → Skjul → Vis. The level is kept on this device, per
// user (localStorage 'way2-gift-level-v3:<user>'), until it is changed.
//
// What «Vis» on a Secret showed (one recipient's gifts, a household member's at «Vis») is only
// for this page visit, and never stored. It is hidden again when the tab is hidden, or after
// IDLE without use, so a gift for a child is not left readable on the screen.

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

// «-v3»: in v2 «Vis» meant «the household blurred», so a stored «Vis» would now show the
// secrets; every device starts again at «Uskarpt».
const storageKey = (user: string | null) =>
  user ? `way2-gift-level-v3:${user}` : 'way2-gift-level-v3';

/** The level as stored on this device: «Uskarpt» when there is none. */
export function readLevel(raw: string | null): GiftLevel {
  try {
    const saved = JSON.parse(raw ?? 'null') as { level?: unknown } | null;
    if (saved?.level === 'hide' || saved?.level === 'show') return saved.level;
  } catch {
    // Not ours, or broken: the first level.
  }
  return 'blur';
}

function save() {
  try {
    localStorage.setItem(storageKey(level.user), JSON.stringify({ level: level.now }));
  } catch {
    // Private mode or full: the level holds for this visit.
  }
}

function here(): string {
  return page.url.pathname;
}

function bump() {
  clearTimeout(timer);
  if (shown.keys.length) timer = setTimeout(hideAll, IDLE);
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
}

/** The level the eye goes to from `now`: Vis → Uskarpt → Skjul → Vis. */
export function nextLevel(now: GiftLevel): GiftLevel {
  return now === 'show' ? 'blur' : now === 'blur' ? 'hide' : 'show';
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
 * How a recipient's gifts (or an idea) are shown at the level now. `secret`: for someone in the
 * household, or a private idea; anything else always shows.
 */
export function giftVeil(key: string, secret: boolean): Veil {
  if (!secret || level.now === 'show') return 'none';
  if (level.now === 'hide') return 'hide';
  return isShown(key) ? 'none' : 'blur';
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

/** The tab is hidden, or nobody touched it for a while: what was shown one by one is hidden again. */
export function hideAll() {
  shown.keys = [];
  clearTimeout(timer);
}
