// A path without a page: v1's old addresses go on to the same page (lib/domain/redirects.ts),
// the rest shows «Fant ikke siden».
import { redirect } from '@sveltejs/kit';
import { redirectFor } from '#lib/domain/redirects.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
  const to = redirectFor(url.pathname, url.search);
  if (to) redirect(307, to);
};
