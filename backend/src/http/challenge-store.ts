// Passkey challenges between the options call and the answer (routes/auth.js), in memory for
// five minutes. /passkey/login-options needs no login, so anyone can add to the store: it is
// swept as it goes and capped, so it cannot grow without bound. When full, the oldest
// challenge goes (that login has to ask again).
//
// All entries live equally long and a key set again moves to the end, so the Map's order is
// the order they expire in: sweeping stops at the first one still good.

type Entry = { challenge: string; expires: number };

export class ChallengeStore {
  readonly #entries = new Map<string, Entry>();
  readonly max: number;
  readonly ttlMs: number;
  readonly now: () => number;

  constructor(max = 10_000, ttlMs = 5 * 60_000, now: () => number = Date.now) {
    this.max = max;
    this.ttlMs = ttlMs;
    this.now = now;
  }

  get size(): number {
    return this.#entries.size;
  }

  set(key: string, challenge: string): void {
    this.#entries.delete(key);
    this.sweep();
    while (this.#entries.size >= this.max) {
      const oldest = this.#entries.keys().next();
      if (oldest.done) break;
      this.#entries.delete(oldest.value);
    }
    this.#entries.set(key, { challenge, expires: this.now() + this.ttlMs });
  }

  /** The challenge, while it is good; null when unknown or expired. */
  get(key: string): string | null {
    const entry = this.#entries.get(key);
    if (!entry) return null;
    if (this.now() > entry.expires) {
      this.#entries.delete(key);
      return null;
    }
    return entry.challenge;
  }

  delete(key: string): void {
    this.#entries.delete(key);
  }

  /** Drops the expired entries (at the front). */
  sweep(): void {
    const now = this.now();
    for (const [key, entry] of this.#entries) {
      if (now <= entry.expires) break;
      this.#entries.delete(key);
    }
  }
}
