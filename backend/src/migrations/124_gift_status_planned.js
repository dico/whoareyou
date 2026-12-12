// «Skal kjøpes» (planned): a gift decided on but not ordered yet, between «Idé» and «Bestilt».
// Ideas then stay out of the budget, and «Skal kjøpes» is what is left to buy (the owner,
// 2026-12-12). Nothing is moved: every gift keeps its status.
const WITH = "ENUM('idea','planned','reserved','purchased','wrapped','given','cancelled') DEFAULT 'idea'";
const WITHOUT = "ENUM('idea','reserved','purchased','wrapped','given','cancelled') DEFAULT 'idea'";

export async function up(knex) {
  await knex.raw(`ALTER TABLE gift_orders MODIFY status ${WITH}`);
}

export async function down(knex) {
  await knex('gift_orders').where('status', 'planned').update({ status: 'idea' });
  await knex.raw(`ALTER TABLE gift_orders MODIFY status ${WITHOUT}`);
}
