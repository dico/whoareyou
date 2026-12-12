// The eye on an occasion's page (secret.svelte.ts): «Vis» the first time (only the household
// blurred), the level stored on this device until it is changed, the eye going round the three,
// and what «Vis» showed one by one hidden again when the tab is hidden or nobody touches it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/gifts/events/e-1') } }));

const USER = 'u-1';
const KEY = `way2-gift-level-v3:${USER}`;

let storage: Map<string, string>;
let win: EventTarget;
let doc: EventTarget & { hidden: boolean };

/** A fresh module (its state is per module), with a device and a tab of its own. */
async function load() {
  vi.resetModules();
  return import('./secret.svelte.ts');
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-09T12:00:00Z'));
  storage = new Map();
  win = new EventTarget();
  doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k)
  });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('readLevel', () => {
  it('is «Uskarpt» without a stored level, or with one that is not ours', async () => {
    const { readLevel } = await load();
    expect(readLevel(null)).toBe('blur');
    expect(readLevel('not json')).toBe('blur');
    expect(readLevel('{"level":"all"}')).toBe('blur');
  });

  it('keeps «Vis» and «Skjul» for good', async () => {
    const { readLevel } = await load();
    expect(readLevel('{"level":"hide"}')).toBe('hide');
    expect(readLevel('{"level":"show"}')).toBe('show');
  });
});

describe('the level', () => {
  it('is «Uskarpt» the first time', async () => {
    const { giftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    expect(giftLevel()).toBe('blur');
  });

  it('is stored per user on this device, and read back on the next visit', async () => {
    const first = await load();
    first.useGiftLevel(USER);
    first.setGiftLevel('hide');
    expect(JSON.parse(storage.get(KEY) ?? '')).toEqual({ level: 'hide' });

    const next = await load();
    next.useGiftLevel(USER);
    expect(next.giftLevel()).toBe('hide');
    // Someone else on the same device starts at «Uskarpt».
    next.useGiftLevel('u-2');
    expect(next.giftLevel()).toBe('blur');
  });

  it('does not read v2’s «Vis» (which kept the household blurred) as showing the household', async () => {
    storage.set(`way2-gift-level-v2:${USER}`, '{"level":"show"}');
    const { giftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    expect(giftLevel()).toBe('blur');
  });

  it('goes round with the eye: Vis → Uskarpt → Skjul → Vis', async () => {
    const { nextLevel } = await load();
    expect(nextLevel('show')).toBe('blur');
    expect(nextLevel('blur')).toBe('hide');
    expect(nextLevel('hide')).toBe('show');
  });

  it('stays as chosen when the tab is hidden or nobody touches it', async () => {
    const { giftLevel, setGiftLevel, useGiftLevel, IDLE } = await load();
    useGiftLevel(USER);
    setGiftLevel('show');
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(IDLE * 3);
    expect(giftLevel()).toBe('show');
  });
});

describe('giftVeil', () => {
  it('never veils a gift for someone outside the household, at any level', async () => {
    const { giftVeil, setGiftLevel, useGiftLevel, GIFT_LEVELS } = await load();
    useGiftLevel(USER);
    for (const level of GIFT_LEVELS) {
      setGiftLevel(level);
      expect(giftVeil('teo', false)).toBe('none');
    }
  });

  it('at «Vis» shows the household too', async () => {
    const { giftVeil, setGiftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    setGiftLevel('show');
    expect(giftVeil('ailo', true)).toBe('none');
  });

  it('at «Uskarpt» blurs the household, and «Vis» shows one', async () => {
    const { giftVeil, reveal, setGiftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    setGiftLevel('blur');
    expect(giftVeil('ailo', true)).toBe('blur');
    reveal('ailo');
    expect(giftVeil('ailo', true)).toBe('none');
    expect(giftVeil('veronica', true)).toBe('blur');
  });

  it('at «Skjul» hides the household, and nothing shows one by one', async () => {
    const { giftVeil, reveal, setGiftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    reveal('ailo');
    setGiftLevel('hide');
    expect(giftVeil('ailo', true)).toBe('hide');
    reveal('ailo');
    expect(giftVeil('ailo', true)).toBe('hide');
    // A new level starts with nothing shown.
    setGiftLevel('blur');
    expect(giftVeil('ailo', true)).toBe('blur');
  });

  it('hides what «Vis» showed when the tab is hidden, or after a while without use', async () => {
    const { giftVeil, reveal, useGiftLevel, IDLE } = await load();
    useGiftLevel(USER);
    reveal('ailo');
    expect(giftVeil('ailo', true)).toBe('none');
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(giftVeil('ailo', true)).toBe('blur');

    reveal('ailo');
    vi.advanceTimersByTime(IDLE - 1000);
    win.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(IDLE - 1000);
    expect(giftVeil('ailo', true)).toBe('none');
    vi.advanceTimersByTime(1000);
    expect(giftVeil('ailo', true)).toBe('blur');
  });
});
