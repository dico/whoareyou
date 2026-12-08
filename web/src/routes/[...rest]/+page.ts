// A path without a page: v1's old addresses and /v2/… go on to the same page
// (lib/domain/redirects.ts), the rest shows «Fant ikke siden».
import { redirect } from '@sveltejs/kit';
import { redirectFor } from '#lib/domain/redirects.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
  const to = redirectFor(url.pathname, url.search);
  if (!to) return;
  // A link from an e-mail sent before the switch (/v2/invite#<token>) keeps its token. load
  // cannot read url.hash, but on a page load the browser's address is this one.
  const hash = location.pathname === url.pathname ? location.hash : '';
  redirect(307, to + hash);
};
