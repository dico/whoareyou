// v1's addresses that the app has under another path. Links in old e-mails and notifications,
// bookmarks and the home screen open the same page. routes/[...rest] asks here first, so only
// paths without a page of their own come here; the rest of v1's paths are the same in the app.

/** v1's path → the app's path (which may have a query of its own). */
const MOVED: Record<string, string> = {
  '/timeline': '/',
  '/gifts/planning': '/gifts',
  '/admin/tenant': '/settings/household',
  '/admin/security': '/settings/household/security',
  '/admin/system': '/settings/system',
  '/admin/trash': '/settings/trash',
  '/admin/labels': '/settings/labels',
  '/admin/signage': '/settings/signage',
  '/admin/export-data': '/settings/export',
  '/admin/duplicates': '/settings/cleanup',
  '/admin/consistency': '/settings/cleanup?tab=relations',
  '/admin/addresses': '/settings/cleanup?tab=addresses',
  '/admin/relationships': '/settings/cleanup?tab=family'
};

/** v2 lived under /v2 until the switch: bookmarks and the home screen may still have it. */
const UNDER_V2 = /^\/v2(\/.*)?$/;

const HERE = 'http://here.invalid';

/**
 * A path on this site, never another: one leading slash (`/v2//evil.com` and `/v2/\evil.com`
 * would otherwise be `//evil.com`, which the browser reads as another site), and Home if it
 * still resolves elsewhere (tabs or line breaks the URL parser drops, say).
 */
function onThisSite(path: string): string {
  const local = '/' + path.replace(/^[/\\]+/, '');
  return new URL(local, HERE).origin === HERE ? local : '/';
}

/** A person's posts had a page of their own in v1; in the app they are a tab on the person. */
const PERSON_POSTS = /^\/contacts\/([^/]+)\/posts$/;

/**
 * Where an old address goes now, with its query (`?post=…`) kept, or null when it is not one.
 * The target's own query wins over the old one (`tab`).
 */
export function redirectFor(pathname: string, search = ''): string | null {
  const v2 = UNDER_V2.exec(pathname);
  if (v2) {
    const rest = onThisSite(v2[1] || '/');
    return onThisSite(redirectFor(rest, search) ?? rest + search);
  }
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const posts = PERSON_POSTS.exec(path);
  const target = posts ? `/contacts/${posts[1]}?tab=timeline` : MOVED[path];
  if (!target) return null;
  const [to = '/', own = ''] = target.split('?');
  const query = new URLSearchParams(search);
  for (const [key, value] of new URLSearchParams(own)) query.set(key, value);
  const rest = query.toString();
  return rest ? `${to}?${rest}` : to;
}
