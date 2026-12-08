// The gift plan's recipients (draft 03c, C): who is on the list for an occasion, with a
// budget each. A couple, a household or a group is one recipient with several members
// (people or groups). Only adds: two tables and four nullable or defaulted columns on
// gift_orders, so v1 keeps working on the same rows.
//
// gift_orders gets:
//   is_chosen     the idea that is picked for the recipient (more than one may be)
//   recipient_id  the plan's recipient the gift or idea is for (v1's gifts have none and
//                 are matched by their recipients instead)
//   giver_name    a giver typed in «Fått» that is not linked to a person or group yet
//   image_url     a photo of the gift itself, for a received gift without a product
export async function up(knex) {
  if (!(await knex.schema.hasTable('gift_event_recipients'))) {
    await knex.schema.createTable('gift_event_recipients', (table) => {
      table.increments('id');
      table.string('uuid', 36).notNullable().unique();
      table.integer('tenant_id').unsigned().notNullable()
        .references('id').inTable('tenants').onDelete('CASCADE');
      table.integer('event_id').unsigned().notNullable()
        .references('id').inTable('gift_events').onDelete('CASCADE');
      table.string('label', 200).nullable();
      table.decimal('budget', 10, 2).nullable();
      table.text('comment').nullable();
      table.integer('position').unsigned().notNullable().defaultTo(0);
      table.integer('created_by').unsigned().nullable()
        .references('id').inTable('users').onDelete('SET NULL');
      table.timestamps(true, true);
      table.index(['tenant_id', 'event_id']);
    });
  }
  if (!(await knex.schema.hasTable('gift_event_recipient_members'))) {
    await knex.schema.createTable('gift_event_recipient_members', (table) => {
      table.increments('id');
      table.integer('recipient_id').unsigned().notNullable()
        .references('id').inTable('gift_event_recipients').onDelete('CASCADE');
      table.integer('contact_id').unsigned().nullable()
        .references('id').inTable('contacts').onDelete('CASCADE');
      table.integer('company_id').unsigned().nullable()
        .references('id').inTable('companies').onDelete('CASCADE');
      table.integer('position').unsigned().notNullable().defaultTo(0);
      table.index('recipient_id');
      table.index('contact_id');
      table.index('company_id');
    });
  }
  const has = (column) => knex.schema.hasColumn('gift_orders', column);
  if (!(await has('is_chosen'))) {
    await knex.schema.alterTable('gift_orders', (table) => {
      table.boolean('is_chosen').notNullable().defaultTo(false);
    });
  }
  if (!(await has('recipient_id'))) {
    await knex.schema.alterTable('gift_orders', (table) => {
      table.integer('recipient_id').unsigned().nullable()
        .references('id').inTable('gift_event_recipients').onDelete('SET NULL');
    });
  }
  if (!(await has('giver_name'))) {
    await knex.schema.alterTable('gift_orders', (table) => {
      table.string('giver_name', 200).nullable();
    });
  }
  if (!(await has('image_url'))) {
    await knex.schema.alterTable('gift_orders', (table) => {
      table.string('image_url', 2048).nullable();
    });
  }
}

export async function down(knex) {
  const has = (column) => knex.schema.hasColumn('gift_orders', column);
  if (await has('recipient_id')) {
    await knex.schema.alterTable('gift_orders', (table) => {
      table.dropForeign(['recipient_id']);
      table.dropColumn('recipient_id');
    });
  }
  for (const column of ['is_chosen', 'giver_name', 'image_url']) {
    if (await has(column)) {
      await knex.schema.alterTable('gift_orders', (table) => {
        table.dropColumn(column);
      });
    }
  }
  await knex.schema.dropTableIfExists('gift_event_recipient_members');
  await knex.schema.dropTableIfExists('gift_event_recipients');
}
