// People (or anything else) tagged in a photo (docs/features.md «Photo tags»): a box on a
// post's photo or on a profile picture, named by a contact or by free text. The box is in
// fractions of the photo (0–1), so it holds for every size of the same picture. A profile
// picture made from a tag (a crop of the same photo) points back at the tag it came from.
export async function up(knex) {
  await knex.schema.createTable('photo_tags', (table) => {
    table.increments('id').primary();
    table.uuid('uuid').notNullable().unique();
    table.integer('tenant_id').unsigned().notNullable()
      .references('id').inTable('tenants').onDelete('CASCADE');
    // The photo: one of the two
    table.integer('post_media_id').unsigned().nullable()
      .references('id').inTable('post_media').onDelete('CASCADE');
    table.integer('contact_photo_id').unsigned().nullable()
      .references('id').inTable('contact_photos').onDelete('CASCADE');
    // Who or what: one of the two
    table.integer('contact_id').unsigned().nullable()
      .references('id').inTable('contacts').onDelete('CASCADE');
    table.string('label', 100).nullable();
    table.decimal('x', 6, 5).notNullable();
    table.decimal('y', 6, 5).notNullable();
    table.decimal('w', 6, 5).notNullable();
    table.decimal('h', 6, 5).notNullable();
    table.integer('created_by').unsigned().nullable()
      .references('id').inTable('users').onDelete('SET NULL');
    table.timestamps(true, true);

    table.index(['tenant_id', 'contact_id']);
  });
  await knex.schema.alterTable('contact_photos', (table) => {
    table.integer('photo_tag_id').unsigned().nullable()
      .references('id').inTable('photo_tags').onDelete('SET NULL');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('contact_photos', (table) => {
    table.dropForeign(['photo_tag_id']);
    table.dropColumn('photo_tag_id');
  });
  await knex.schema.dropTable('photo_tags');
}
