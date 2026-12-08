// Param matchers for the routes (`[uuid=uuid]`, `[id=int]`). A value that does not match
// opens «Fant ikke siden» (routes/[...rest]) instead of the page, so a path like
// /contacts/..%2Fauth%2Fsessions never becomes an API call to another endpoint with the
// user's login. lib/api/client.ts (apiUrl) refuses such paths as well. The pages with a
// token (/w/, /signage/) encode it and send no login.
import { defineParams } from '@sveltejs/kit/params';

/** UUIDs, and the short ids of the e2e fixtures (`p-ella`): no `/`, `.`, `%`, `?` or `#`. */
const UUID = /^[A-Za-z0-9_-]{1,64}$/;
const INT = /^[0-9]{1,12}$/;

export const params = defineParams({
  uuid: (param) => (UUID.test(param) ? param : undefined),
  int: (param) => (INT.test(param) ? param : undefined)
});
