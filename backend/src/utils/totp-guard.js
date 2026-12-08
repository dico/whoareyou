// Guards the codes from the authenticator app (TOTP) at sign-in, per account:
// - after MAX_WRONG wrong codes (backup codes included) the account takes no code for
//   LOCK_MS, whichever challenge or address they come from;
// - a code that let someone in cannot be used again, within its window of ±30 s.
// Kept in memory: one API process serves the app, and a restart only forgets a lock.

const MAX_WRONG = 5;
const LOCK_MS = 15 * 60 * 1000;

/** userId → wrong codes since `since`. */
const wrong = new Map();
/** userId → the time step of the last code that was let in. */
const lastStep = new Map();

/** Whether the account takes no codes right now. */
export function totpLocked(userId) {
  const entry = wrong.get(userId);
  if (!entry) return false;
  if (Date.now() - entry.since > LOCK_MS) {
    wrong.delete(userId);
    return false;
  }
  return entry.count >= MAX_WRONG;
}

/** A wrong code. True when that locks the account. */
export function totpWrong(userId) {
  const now = Date.now();
  const entry = wrong.get(userId);
  const fresh = !entry || now - entry.since > LOCK_MS;
  const next = fresh ? { count: 1, since: now } : { count: entry.count + 1, since: entry.since };
  wrong.set(userId, next);
  return next.count >= MAX_WRONG;
}

/**
 * The code for time step `step` was right. False when that step (or a later one) was
 * already used: the same code again. Otherwise it is remembered and the wrong codes forgotten.
 */
export function totpAccepted(userId, step) {
  const last = lastStep.get(userId);
  if (last !== undefined && step <= last) return false;
  lastStep.set(userId, step);
  wrong.delete(userId);
  return true;
}

/** A backup code let someone in: the wrong codes are forgotten. */
export function totpBackupUsed(userId) {
  wrong.delete(userId);
}
