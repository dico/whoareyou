// Copy text, and the phone's share sheet. The Clipboard API needs a secure page (https or
// localhost); on plain http in dev a hidden text area and execCommand do the copying.

/** Copies the text; false when the browser would not. */
export async function copyText(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Denied (no focus, a policy): try the old way.
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  try {
    // The fallback for pages that are not secure; deprecated, but still supported.
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

/** Whether the device has a share sheet for links (phones, some desktops). */
export function canShare(): boolean {
  return typeof navigator.share === 'function';
}

/** Opens the share sheet; false when it was not shown or the person closed it. */
export async function shareLink(url: string, title: string): Promise<boolean> {
  if (!canShare()) return false;
  try {
    await navigator.share({ url, title });
    return true;
  } catch {
    return false;
  }
}
