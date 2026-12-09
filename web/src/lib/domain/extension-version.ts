// Whether the Chrome extension installed in this browser is older than the one WhoareYou
// offers (Innstillinger → Chrome-utvidelse), and whether the app has said so already: the
// notice comes once per new version (localStorage), never again for the same one.

const NOTICE_KEY = 'way2-extension-notice';

/** Compares Chrome versions («1.2.0», «1.10»): negative when `a` is older than `b`. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * The installed extension is older than the one on offer. A newer one (the owner's own,
 * loaded from the repo) or none at all is not.
 */
export function isOutdated(installed: string | null, offered: string | null | undefined): boolean {
  return installed !== null && !!offered && compareVersions(installed, offered) < 0;
}

/** The app has told about `version` on this device already. */
export function noticeShown(version: string): boolean {
  try {
    return localStorage.getItem(NOTICE_KEY) === version;
  } catch {
    return false;
  }
}

/** Remember that the app has told about `version`, so it is not said again. */
export function markNoticeShown(version: string): void {
  try {
    localStorage.setItem(NOTICE_KEY, version);
  } catch {
    // Storage is off (private window): the notice may come again, which is harmless.
  }
}
