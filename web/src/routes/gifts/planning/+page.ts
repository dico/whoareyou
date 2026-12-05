// v1's loose ideas live on the plan in v2 (each person's ideas show with them).
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

export const load: PageLoad = () => {
  redirect(307, resolve('/gifts'));
};
