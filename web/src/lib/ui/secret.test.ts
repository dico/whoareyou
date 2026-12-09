// The eye on an occasion's page (secret.svelte.ts): the level the first time, the one stored on
// this device, and «Vis» giving way to «Uskarpt» when the tab is hidden or nobody touches it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/gifts/events/e-1') } }));

const USER = 'u-1';
const KEY = `way2-gift-level:${USER}`;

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

  it('keeps «Skjul» and «Uskarpt» for good, and «Vis» only while it is fresh', async () => {
    const { readLevel, IDLE } = await load();
    const now = Date.now();
    expect(readLevel('{"level":"hide"}', now)).toBe('hide');
    expect(readLevel('{"level":"blur"}', now)).toBe('blur');
    expect(readLevel(JSON.stringify({ level: 'show', at: now - 10_000 }), now)).toBe('show');
    expect(readLevel(JSON.stringify({ level: 'show', at: now - IDLE }), now)).toBe('blur');
    expect(readLevel('{"level":"show"}', now)).toBe('blur');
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

  it('keeps «Vis» over a reload right away, not over one a while later', async () => {
    const first = await load();
    first.useGiftLevel(USER);
    first.setGiftLevel('show');

    vi.advanceTimersByTime(30_000);
    const soon = await load();
    soon.useGiftLevel(USER);
    expect(soon.giftLevel()).toBe('show');

    vi.advanceTimersByTime(first.IDLE);
    const later = await load();
    later.useGiftLevel(USER);
    expect(later.giftLevel()).toBe('blur');
  });

  it('goes from «Vis» to «Uskarpt» after a while without use, and a touch puts that off', async () => {
    const { giftLevel, setGiftLevel, useGiftLevel, IDLE } = await load();
    useGiftLevel(USER);
    setGiftLevel('show');
    vi.advanceTimersByTime(IDLE - 1000);
    win.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(IDLE - 1000);
    expect(giftLevel()).toBe('show');
    vi.advanceTimersByTime(1000);
    expect(giftLevel()).toBe('blur');
  });

  it('goes from «Vis» to «Uskarpt» when the tab is hidden, and «Skjul» stays', async () => {
    const { giftLevel, setGiftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    setGiftLevel('show');
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(giftLevel()).toBe('blur');

    setGiftLevel('hide');
    doc.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60 * 60_000);
    expect(giftLevel()).toBe('hide');
  });
});

describe('giftVeil', () => {
  it('at «Vis» blurs only the household, until «Vis» on the recipient', async () => {
    const { giftVeil, reveal, setGiftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    setGiftLevel('show');
    expect(giftVeil('teo', false)).toBe('none');
    expect(giftVeil('ailo', true)).toBe('blur');
    reveal('ailo');
    expect(giftVeil('ailo', true)).toBe('none');
  });

  it('at «Uskarpt» blurs everyone, and «Vis» shows one', async () => {
    const { giftVeil, reveal, useGiftLevel } = await load();
    useGiftLevel(USER);
    expect(giftVeil('teo', false)).toBe('blur');
    reveal('teo');
    expect(giftVeil('teo', false)).toBe('none');
    expect(giftVeil('mats', false)).toBe('blur');
  });

  it('at «Skjul» hides everyone, and nothing shows one by one', async () => {
    const { giftVeil, reveal, setGiftLevel, useGiftLevel } = await load();
    useGiftLevel(USER);
    reveal('teo');
    setGiftLevel('hide');
    expect(giftVeil('teo', false)).toBe('hide');
    reveal('teo');
    expect(giftVeil('teo', false)).toBe('hide');
    // A new level starts with nothing shown.
    setGiftLevel('blur');
    expect(giftVeil('teo', false)).toBe('blur');
  });

  it('hides what «Vis» showed when the tab is hidden', async () => {
    const { giftVeil, reveal, useGiftLevel } = await load();
    useGiftLevel(USER);
    reveal('teo');
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(giftVeil('teo', false)).toBe('blur');
  });
});
