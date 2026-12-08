// The passkey challenges (http/challenge-store.ts): good for five minutes, swept as new ones
// come, and never more than the cap, so calls to /passkey/login-options without a login
// cannot fill the memory.
import { describe, expect, it } from 'vitest';
import { ChallengeStore } from '../../src/http/challenge-store.ts';

function clock() {
  let now = 1_000_000;
  return { now: () => now, pass: (ms: number) => (now += ms) };
}

describe('ChallengeStore', () => {
  it('gives a challenge back until it expires, and not after', () => {
    const time = clock();
    const store = new ChallengeStore(10, 5 * 60_000, time.now);
    store.set('auth_a', 'a');
    expect(store.get('auth_a')).toBe('a');
    time.pass(5 * 60_000);
    expect(store.get('auth_a')).toBe('a');
    time.pass(1);
    expect(store.get('auth_a')).toBeNull();
    expect(store.size).toBe(0);
    expect(store.get('unknown')).toBeNull();
  });

  it('forgets a deleted challenge, and a key set again gets a new one and a new five minutes', () => {
    const time = clock();
    const store = new ChallengeStore(10, 1000, time.now);
    store.set('reg_1', 'old');
    time.pass(800);
    store.set('reg_1', 'new');
    time.pass(800);
    expect(store.get('reg_1')).toBe('new');
    store.delete('reg_1');
    expect(store.get('reg_1')).toBeNull();
  });

  it('sweeps the expired ones when a new one comes', () => {
    const time = clock();
    const store = new ChallengeStore(1000, 1000, time.now);
    for (let i = 0; i < 100; i++) store.set(`auth_${i}`, String(i));
    time.pass(1001);
    store.set('auth_new', 'new');
    expect(store.size).toBe(1);
  });

  it('never holds more than the cap: the oldest goes', () => {
    const store = new ChallengeStore(3, 60_000, clock().now);
    for (let i = 0; i < 1000; i++) store.set(`auth_${i}`, String(i));
    expect(store.size).toBe(3);
    expect(store.get('auth_996')).toBeNull();
    expect(store.get('auth_997')).toBe('997');
    expect(store.get('auth_999')).toBe('999');
  });
});
