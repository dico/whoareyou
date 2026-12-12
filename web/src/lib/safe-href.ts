// Links made from what people typed or a page gave us (a link card, a shop, a website field):
// only http(s) is opened. javascript:, data: and the like would run in the app's page
// (docs/security-network.md «Links from users»). The server refuses them on new data; old rows can
// still hold anything, so every such href in v2 goes through here.

/** The schemes besides http(s) a link may have where it is meant to: a phone number, an e-mail. */
export type ExtraScheme = 'mailto' | 'tel' | 'sms';

/**
 * The address to put in href or src, or null when it is not a web address (or one of
 * `also`). Leading and trailing spaces are taken off; an address without a scheme is not a
 * link (a browser would read it as a path in the app).
 */
export function safeHref(
  url: string | null | undefined,
  also: readonly ExtraScheme[] = []
): string | null {
  if (typeof url !== 'string') return null;
  const value = url.trim();
  // A browser drops tabs and line breaks inside a scheme (java\tscript:), so any of those,
  // or other control characters, make it no link at all.
  // eslint-disable-next-line no-control-regex -- that is the point
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1]?.toLowerCase();
  if (scheme === 'http' || scheme === 'https') return /^https?:\/\/\S/i.test(value) ? value : null;
  if (scheme && (also as readonly string[]).includes(scheme)) return value;
  return null;
}
