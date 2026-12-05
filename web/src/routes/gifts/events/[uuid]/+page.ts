// v1's page for one occasion is its plan in v2.
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
  redirect(307, `${resolve('/gifts')}?event=${encodeURIComponent(params.uuid)}`);
};
