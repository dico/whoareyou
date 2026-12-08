// A whole address pasted into the street field («Karl Johans vei 49, 7100 Rissa») is split
// into street, postal code and town (AddressSheet), as v1's utils/address-paste.js. Pure, so
// it can be tested without the form.

export type PastedAddress = { street: string; postal_code: string; city: string };

/** «7100 Rissa» (four or five digits, then the town). */
const POSTAL_PART = /^(\d{4,5})\s+(\p{L}[\p{L}\s.'-]*)$/u;

/**
 * The parts of a one-line or several-line address, or null when the text is not one (a
 * street alone is left as it is). A country after the town is dropped:
 *   «Karl Johans vei 49, 7100 Rissa», «Karl Johans vei 49\n7100 Rissa\nNorge»,
 *   «Karl Johans vei 49 7100 Rissa»
 */
export function parseAddress(text: string | null | undefined): PastedAddress | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;

  const parts = raw
    .split(/\s*[,\n\r]+\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    // The last part like «1234 Town»; what comes after it (a country) is dropped
    for (let i = parts.length - 1; i >= 1; i--) {
      const m = POSTAL_PART.exec(parts[i] ?? '');
      if (m?.[1] && m[2]) {
        return { street: parts.slice(0, i).join(', '), postal_code: m[1], city: m[2].trim() };
      }
    }
    return null;
  }

  // No separator: «Street 12 7100 Rissa»
  const m = /^(.+?\S)\s+(\d{4})\s+(\p{L}[\p{L}\s.'-]*)$/u.exec(raw);
  if (m?.[1] && m[2] && m[3]) return { street: m[1], postal_code: m[2], city: m[3].trim() };
  return null;
}
