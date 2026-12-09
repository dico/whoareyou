// The Monica import (27 March 2026) brought 37 yearly reminders «Gratuler X med dagen» and
// «Wish happy birthday to X», each a day after the birthday. The built-in birthday notices
// already cover them, so the owner had them taken away (2026-12-09). The import's other
// reminders (a visit, anniversaries of deaths) stay.
//
// Only rows from that import match: yearly, not birthday-flagged, made that night, with one
// of the two titles. A backup is taken before the deploy; there is no way back here.
export async function up(knex) {
  await knex('reminders')
    .where({ is_recurring: true, is_birthday: false })
    .whereBetween('created_at', ['2026-03-27 00:00:00', '2026-03-27 23:59:59'])
    .where((q) =>
      q.where('title', 'like', 'Gratuler % med dagen').orWhere('title', 'like', 'Wish happy birthday to %')
    )
    .del();
}

export function down() {}
