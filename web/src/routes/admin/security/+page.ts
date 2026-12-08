// v1's household security (trusted networks, who is signed in) is a page under «Husstand og
// medlemmer» in v2's settings.
import { redirect } from '@sveltejs/kit';
import { v2Path } from '#lib/domain/nav.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = () => {
  redirect(307, v2Path('/settings/household/security'));
};
