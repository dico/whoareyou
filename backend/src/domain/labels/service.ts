// The only code that writes labels and who has them (domain/ownership.ts). v1's
// label routes (routes/labels.js) still write directly until labels move here
// (phase 6, «Kretser og merkelapper»); for now this holds what other areas need.
import type { Knex } from 'knex';

/** Every label off a person, in the caller's transaction (deleted for good, domain/contacts/bin.ts). */
export async function removeAllLabels(tx: Knex.Transaction, contactId: number): Promise<void> {
  await tx('contact_labels').where({ contact_id: contactId }).del();
}
