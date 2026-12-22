// Guards passwords at sign-in, per address typed: after MAX_WRONG wrong passwords the
// address takes no password for LOCK_MS, from any IP. The per-IP limit (app.js) stops one
// machine; this stops many machines guessing one account. Unknown addresses are counted
// the same way, so the 429 never tells whether an account exists. A passkey still works.
// Kept in memory, like utils/totp-guard.js: one API process, and a restart only forgets a lock.

const MAX_WRONG = 10;
const LOCK_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 10_000;

/** email → wrong passwords since `since`. */
const wrong = new Map();

const expired = (entry, now) => now - entry.since > LOCK_MS;

/** Whether the address takes no password right now. */
export function loginLocked(email) {
  const entry = wrong.get(email);
  if (!entry) return false;
  if (expired(entry, Date.now())) {
    wrong.delete(email);
    return false;
  }
  return entry.count >= MAX_WRONG;
}

/** A wrong password (or an unknown address). */
export function loginWrong(email) {
  const now = Date.now();
  if (wrong.size >= MAX_ENTRIES) {
    for (const [key, entry] of wrong) if (expired(entry, now)) wrong.delete(key);
  }
  const entry = wrong.get(email);
  const fresh = !entry || expired(entry, now);
  wrong.set(email, fresh ? { count: 1, since: now } : { count: entry.count + 1, since: entry.since });
}

/** The right password: the count starts over. */
export function loginAccepted(email) {
  wrong.delete(email);
}
