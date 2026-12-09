// Searching for a phone number: the digits of what was typed, the way they are compared with
// stored numbers that have their spaces, dashes, brackets and + taken out.
// «+47 912 34 567», «0047 91234567» and «912 34 567» all become «91234567», which is found
// inside a stored «+4791234567» as well as «912 34 567».

/** At least this many digits before a search counts as a number (fewer finds too much). */
export const PHONE_MIN_DIGITS = 3;

/**
 * The digits to look for, or null when the search is not a phone number (it has letters, or
 * too few digits).
 */
export function phoneDigits(q) {
  const text = String(q ?? '').trim();
  if (!/^[\d\s+\-().]+$/.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('0047')) digits = digits.slice(4);
  else if (text.startsWith('+47') || (digits.startsWith('47') && digits.length === 10)) {
    digits = digits.slice(2);
  }
  return digits.length >= PHONE_MIN_DIGITS ? digits : null;
}

/** SQL for a stored value with the same characters taken out (MySQL). */
export function normalizedPhoneSql(column) {
  return `REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${column}, ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), '.', '')`;
}
