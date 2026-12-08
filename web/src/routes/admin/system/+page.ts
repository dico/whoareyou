// v1's system administration is «Systemadministrasjon» in v2's settings.
import { redirect } from '@sveltejs/kit';
import { v2Path } from '#lib/domain/nav.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = () => {
  redirect(307, v2Path('/settings/system'));
};
