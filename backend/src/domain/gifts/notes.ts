// The gift note about a person or group («Gavenotat»: sizes, what they like, what they have).
// It is kept apart from the contact's own note (contacts.notes), belongs to the person rather
// than to an occasion, and only the gift pages show it. Whoever may see the person may read
// and write it, except the person themselves: the note about the caller's own contact, or
// about a group they are in now (the same membership as the surprise rule), is never read out
// to them or written by them (docs/security-access.md «Gifts are secret from their recipients»). It
// is not otherwise part of the surprise rule.
import { db } from '../../db.js';
import type { GiftNoteInput } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { surpriseSubject } from './access.ts';

/** The caller as the notes see them: their contact and the groups it is in (surpriseSubject). */
type Self = { selfId: number | null; groups: ReadonlySet<number> };

/** The notes about these people and groups, by id; the caller's own, and their groups', are left out. */
export async function giftNotes(
  ctx: MemberCtx,
  contactIds: readonly number[],
  groupIds: readonly number[],
  self: Self
): Promise<{ contacts: Map<number, string>; groups: Map<number, string> }> {
  const people = contactIds.filter((id) => id !== self.selfId);
  const teams = groupIds.filter((id) => !self.groups.has(id));
  const rows = people.length || teams.length
    ? ((await db('gift_notes')
        .where('tenant_id', ctx.tenantId)
        .where((w) => {
          if (people.length) w.orWhereIn('contact_id', people);
          if (teams.length) w.orWhereIn('company_id', teams);
        })
        .select('contact_id', 'company_id', 'note')) as { contact_id: number | null; company_id: number | null; note: string }[])
    : [];
  const contacts = new Map<number, string>();
  const groups = new Map<number, string>();
  for (const r of rows) {
    if (r.contact_id !== null) contacts.set(r.contact_id, r.note);
    else if (r.company_id !== null) groups.set(r.company_id, r.note);
  }
  return { contacts, groups };
}

/**
 * PUT /api/gifts/notes: write or clear the note about someone the caller may see (not
 * themselves, nor a group they are in).
 */
export async function saveGiftNote(anyCtx: Ctx, input: GiftNoteInput): Promise<void> {
  const ctx = requireMember(anyCtx);
  const self = await surpriseSubject(ctx);
  let target: { contact_id: number | null; company_id: number | null };
  if (input.type === 'contact') {
    const person = (await db('contacts').modify(visibleContacts(ctx)).where('contacts.uuid', input.uuid).first('contacts.id')) as
      | { id: number }
      | undefined;
    if (!person || person.id === self.selfId) throw new NotFoundError('Contact not found');
    target = { contact_id: person.id, company_id: null };
  } else {
    const group = (await db('companies').where({ uuid: input.uuid, tenant_id: ctx.tenantId }).first('id')) as
      | { id: number }
      | undefined;
    if (!group || self.groups.has(group.id)) throw new NotFoundError('Group not found');
    target = { contact_id: null, company_id: group.id };
  }
  const note = input.note?.trim() || null;
  const where = target.contact_id !== null ? { contact_id: target.contact_id } : { company_id: target.company_id };
  await withTx(ctx, async (tx, emit) => {
    const existing = (await tx('gift_notes').where({ ...where, tenant_id: ctx.tenantId }).first('id')) as { id: number } | undefined;
    if (!note) {
      if (existing) await tx('gift_notes').where({ id: existing.id }).del();
    } else if (existing) {
      await tx('gift_notes').where({ id: existing.id }).update({ note, updated_by: ctx.userId, updated_at: tx.fn.now() });
    } else {
      await tx('gift_notes').insert({ tenant_id: ctx.tenantId, ...target, note, updated_by: ctx.userId });
    }
    emit('gift.note.changed', {});
  });
}
