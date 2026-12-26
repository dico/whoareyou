// Guards passwords at sign-in, per account: after ten tries without the right password the
// account takes none for 15 minutes, from any IP. The per-IP limit (app.js) stops one machine;
// this stops many machines guessing one account. Unknown addresses are counted the same way,
// so the 429 never tells whether an account exists. A passkey still works. Portal guests'
// passwords have the same guard (routes/portal.js).
import { createAttemptGuard } from './attempt-guard.js';

const guard = createAttemptGuard({ max: 10, lockMs: 15 * 60 * 1000 });

/**
 * What the tries are counted by. The account, when the address has one: MySQL finds it by
 * other spellings too («Kåri@» and «kari@»), and each must not get tries of its own. Without
 * one, the address with accents and case taken away, as MySQL compares it.
 */
export function loginKey(kind, email, accountId) {
  if (accountId) return `${kind}:${accountId}`;
  return `${kind}:${email.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()}`;
}

/** Takes one try before the password is checked; false when the account is locked. */
export const loginTry = (key) => guard.take(key);

/** The right password: the count starts over. */
export const loginAccepted = (key) => guard.clear(key);
