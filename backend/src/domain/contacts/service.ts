// The only code that writes to the contact tables (domain/ownership.ts). v1's
// routes still write directly until each write moves here (plan, phase 3).
import { db } from '../../db.js';
import type { MemberCtx } from './access.ts';

/**
 * Remembers that the caller opened the person: per user (the "recently viewed"
 * list) and on the person (kept for a household-wide list later). Best effort:
 * a failure is logged and never fails the page.
 */
export function recordView(ctx: MemberCtx, contactId: number): void {
  db('contacts')
    .where({ id: contactId })
    .update({ last_viewed_at: db.fn.now() })
    .catch((err: Error) => console.error('contacts.last_viewed_at update failed:', err.message));
  db.raw(
    `INSERT INTO contact_views (user_id, contact_id, tenant_id, viewed_at)
     VALUES (?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE viewed_at = NOW()`,
    [ctx.userId, contactId, ctx.tenantId]
  ).catch((err: Error) => console.error('contact_views upsert failed:', err.message));
}
