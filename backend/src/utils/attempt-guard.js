// Counts tries per key (an account, an address): after `max` tries the key is locked until
// `lockMs` after the first of them. Kept in memory: one API process, and a restart only
// forgets a lock. Used for passwords (utils/login-guard.js) and e-mail codes
// (utils/email-login-code.js).

const MAX_ENTRIES = 10_000;

export function createAttemptGuard({ max, lockMs }) {
  /** key → tries since `since`. */
  const tries = new Map();
  const live = (key, now) => {
    const entry = tries.get(key);
    if (entry && now - entry.since > lockMs) {
      tries.delete(key);
      return undefined;
    }
    return entry;
  };

  return {
    /** Whether the key gets no more tries right now. */
    locked(key) {
      return (live(key, Date.now())?.count ?? 0) >= max;
    },
    /**
     * Takes one try; false when there are none left. Call it before the check itself: tries
     * that run at the same time are then counted too. `clear` gives them back when it was right.
     */
    take(key) {
      const now = Date.now();
      const entry = live(key, now);
      if (entry) {
        if (entry.count >= max) return false;
        entry.count += 1;
        return true;
      }
      if (tries.size >= MAX_ENTRIES) {
        for (const [k, e] of tries) if (now - e.since > lockMs) tries.delete(k);
      }
      tries.set(key, { count: 1, since: now });
      return true;
    },
    /** The right one: the count starts over. */
    clear(key) {
      tries.delete(key);
    },
  };
}
