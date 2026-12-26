import { AppError } from './errors.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Control characters and ones that don't show (zero-width space, soft hyphen …): MySQL skips
// them when it compares, so an address with one would be another spelling of the same account.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;

export function validateEmail(email) {
  if (typeof email !== 'string' || !EMAIL_REGEX.test(email) || INVISIBLE.test(email)) {
    throw new AppError('Invalid email address');
  }
  return email.toLowerCase().trim();
}

export function validateRequired(fields, body) {
  for (const field of fields) {
    if (!body[field] || (typeof body[field] === 'string' && !body[field].trim())) {
      throw new AppError(`${field} is required`);
    }
  }
}

export function validatePassword(password) {
  if (!password || password.length < 8) {
    throw new AppError('Password must be at least 8 characters');
  }
  return password;
}
