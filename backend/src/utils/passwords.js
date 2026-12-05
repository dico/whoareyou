// Password hashing for accounts: bcrypt with 12 rounds, as everywhere in v1.
// TypeScript services use these (the backend has no types for bcrypt).
import bcrypt from 'bcrypt';
import crypto from 'crypto';

const SALT_ROUNDS = 12;

/** @param {string} password @returns {Promise<string>} */
export function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/** @param {string} password @param {string} hash @returns {Promise<boolean>} */
export function checkPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/** A hash nobody knows the password for: members without login (the column is NOT NULL). */
export function unusablePasswordHash() {
  return hashPassword(crypto.randomBytes(32).toString('hex'));
}

/** A password for an invitation, shown once in the welcome e-mail. */
export function generatedPassword() {
  return crypto.randomBytes(12).toString('base64url');
}
