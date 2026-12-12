// Everyone signs in once more after the deploy that moved the refresh token into the httpOnly
// cookie (docs/security-auth.md, «Session cookie»). Before, v1 and v2 kept the refresh token in
// localStorage, and v1 had an XSS hole in prod, so a token from then may have leaked. Ending
// every session there is makes all of them worthless, whether they come in the body of
// /refresh (no longer read) or are put in a cookie. Portal sessions and API tokens are not
// touched.
export async function up(knex) {
  await knex('sessions').where({ is_active: true }).update({ is_active: false });
}

export async function down() {
  // Ended sessions stay ended.
}
