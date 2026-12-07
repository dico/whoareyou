// Invitations to a household by link: the only way in besides v1's invitation with a
// password (members.ts). The admin chooses how long the link lasts (or no expiry), and
// can send a new link (the old one stops working) or withdraw it. The invited member is a
// users row without a usable password, inactive, until they open the link and choose a
// password; then they are signed in, as after a login. The token is only in the link
// (after #, so it is never in a server log) and in the e-mail; the table keeps its hash.
// The only code that writes invitations (domain/ownership.ts).
import { randomBytes, randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  InvitationAccept,
  InvitationInfo,
  InvitationResend,
  InvitationSent,
  MemberInvitation
} from '../../contracts.ts';
import { systemCtx, type Ctx } from '../../platform/ctx.ts';
import { ConflictError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { sendEmail } from '../../services/email.js';
import { hashPassword } from '../../utils/passwords.js';
import { hashToken } from '../../utils/session.js';
import { validatePassword } from '../../utils/validation.js';
import { requireAdmin } from './household.ts';

/** When the admin does not choose: a week. */
export const DEFAULT_INVITATION_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The page in v2 that accepts an invitation. Moves with v2 at the switch (phase 7). */
const INVITE_PAGE = '/v2/invite';

function appUrl(): string {
  return (process.env.CORS_ORIGIN || 'http://whoareyou.local').replace(/\/$/, '');
}

export function inviteLink(token: string): string {
  return `${appUrl()}${INVITE_PAGE}#${token}`;
}

function expiryFor(days: number | null | undefined, now = Date.now()): Date | null {
  const chosen = days === undefined ? DEFAULT_INVITATION_DAYS : days;
  return chosen === null ? null : new Date(now + chosen * DAY_MS);
}

const iso = (d: Date | string) => new Date(d).toISOString();

/** The invitation columns as members.ts selects them with the member. */
export type InvitationRow = {
  invitation_expires_at: Date | string | null;
  invitation_sent_at: Date | string | null;
  invitation_accepted_at: Date | string | null;
  invitation_revoked_at: Date | string | null;
};

type Stored = {
  id: number;
  tenant_id: number;
  user_id: number;
  expires_at: Date | string | null;
  accepted_at: Date | string | null;
  revoked_at: Date | string | null;
};

function statusOf(i: Pick<Stored, 'expires_at' | 'accepted_at' | 'revoked_at'>, now = Date.now()) {
  if (i.accepted_at) return 'accepted' as const;
  if (i.revoked_at) return 'revoked' as const;
  if (i.expires_at && new Date(i.expires_at).getTime() <= now) return 'expired' as const;
  return 'pending' as const;
}

/** For the members list: an open invitation, or null when there is none or it was accepted. */
export function invitationStatus(row: InvitationRow): MemberInvitation | null {
  // Without an invitations row the left join gives only nulls; a row always has sent_at.
  if (row.invitation_sent_at === null) return null;
  const status = statusOf({
    expires_at: row.invitation_expires_at,
    accepted_at: row.invitation_accepted_at,
    revoked_at: row.invitation_revoked_at
  });
  if (status === 'accepted') return null;
  return {
    status,
    expires_at: row.invitation_expires_at === null ? null : iso(row.invitation_expires_at),
    sent_at: iso(row.invitation_sent_at)
  };
}

/**
 * Inside the invitation's transaction (members.ts, inviteMember): a new link for the member.
 * Returns the token, which is only ever in the link.
 */
export async function createInvitation(
  tx: Knex.Transaction,
  m: { tenantId: number; userId: number; invitedBy: number; days: number | null | undefined }
): Promise<{ token: string; expiresAt: Date | null }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = expiryFor(m.days);
  await tx('invitations').insert({
    uuid: randomUUID(),
    tenant_id: m.tenantId,
    user_id: m.userId,
    token_hash: hashToken(token),
    expires_at: expiresAt,
    invited_by: m.invitedBy,
    sent_at: new Date()
  });
  return { token, expiresAt };
}

const TEXT = {
  nb: {
    subject: (household: string) => `Invitasjon til ${household} på WhoareYou`,
    hello: (name: string) => `Hei ${name},`,
    invited: (household: string) => `Du er invitert til «${household}» på WhoareYou.`,
    action: 'Velg et passord og logg inn',
    until: (date: string) => `Lenken virker til ${date}.`,
    forever: 'Lenken virker til du har brukt den.',
    ignore: 'Om du ikke ventet denne e-posten, kan du se bort fra den.',
    locale: 'nb-NO'
  },
  en: {
    subject: (household: string) => `Invitation to ${household} on WhoareYou`,
    hello: (name: string) => `Hi ${name},`,
    invited: (household: string) => `You have been invited to "${household}" on WhoareYou.`,
    action: 'Choose a password and sign in',
    until: (date: string) => `The link works until ${date}.`,
    forever: 'The link works until you have used it.',
    ignore: 'If you did not expect this e-mail, you can ignore it.',
    locale: 'en-GB'
  }
} as const;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/**
 * The e-mail with the link, after the commit. Returns the link (for the admin, once) and
 * whether the e-mail went out, so the admin can share the link another way when it did not.
 */
export async function sendInvitation(
  tenantId: number,
  m: { to: string; firstName: string; token: string; expiresAt: Date | null; language?: 'nb' | 'en' | undefined }
): Promise<{ link: string; sent: boolean }> {
  const link = inviteLink(m.token);
  const text = TEXT[m.language ?? 'nb'];
  try {
    const tenant = (await db('tenants').where({ id: tenantId }).first('name')) as { name: string };
    const date = m.expiresAt
      ? m.expiresAt.toLocaleDateString(text.locale, { day: 'numeric', month: 'long', year: 'numeric' })
      : null;
    const lasts = date ? text.until(date) : text.forever;
    const sent = (await sendEmail({
      to: m.to,
      subject: text.subject(tenant.name),
      text: [text.hello(m.firstName), '', text.invited(tenant.name), '', `${text.action}: ${link}`, '', lasts, text.ignore].join(
        '\n'
      ),
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto">
          <p>${escapeHtml(text.hello(m.firstName))}</p>
          <p>${escapeHtml(text.invited(tenant.name))}</p>
          <p><a href="${escapeHtml(link)}" style="color:#007AFF">${escapeHtml(text.action)}</a></p>
          <p style="color:#8E8E93;font-size:13px">${escapeHtml(lasts)} ${escapeHtml(text.ignore)}</p>
        </div>
      `,
      attachments: undefined
    })) as boolean;
    return { link, sent };
  } catch (err) {
    console.error('Failed to send invitation email:', (err as Error).message);
    return { link, sent: false };
  }
}

/** The member's invitation in this household, if they have one that was not accepted. */
async function openInvitation(ctx: Ctx, memberUuid: string) {
  const row = (await db('invitations')
    .join('users', 'users.id', 'invitations.user_id')
    .where({ 'invitations.tenant_id': ctx.tenantId, 'users.uuid': memberUuid })
    .first(
      'invitations.id',
      'invitations.user_id',
      'invitations.accepted_at',
      'invitations.revoked_at',
      'invitations.expires_at',
      'users.email',
      'users.first_name',
      'users.language'
    )) as
    | (Stored & { email: string | null; first_name: string; language: string | null })
    | undefined;
  if (!row) throw new NotFoundError('Invitation not found');
  if (row.accepted_at) throw new ConflictError('The invitation has been accepted');
  return row;
}

/**
 * POST /api/auth/members/:uuid/invitation (admins): a new link, also after it expired or
 * was withdrawn. The old link stops working.
 */
export async function resendInvitation(
  anyCtx: Ctx,
  memberUuid: string,
  input: InvitationResend
): Promise<InvitationSent & { userId: number }> {
  const ctx = await requireAdmin(anyCtx);
  const invitation = await openInvitation(ctx, memberUuid);
  if (!invitation.email) throw new ConflictError('The member has no e-mail address');
  const token = randomBytes(32).toString('base64url');
  const expiresAt = expiryFor(input.expires_in_days);
  await withTx(ctx, async (tx, emit) => {
    await tx('invitations').where({ id: invitation.id }).update({
      token_hash: hashToken(token),
      expires_at: expiresAt,
      revoked_at: null,
      sent_at: new Date(),
      invited_by: ctx.userId,
      updated_at: new Date()
    });
    emit('household.changed', {});
  });
  const language = input.language ?? (invitation.language === 'en' ? 'en' : 'nb');
  const sent = await sendInvitation(ctx.tenantId, {
    to: invitation.email,
    firstName: invitation.first_name,
    token,
    expiresAt,
    language
  });
  return {
    invite_link: sent.link,
    email_sent: sent.sent,
    expires_at: expiresAt === null ? null : expiresAt.toISOString(),
    userId: invitation.user_id
  };
}

/** DELETE /api/auth/members/:uuid/invitation (admins): the link stops working. */
export async function revokeInvitation(anyCtx: Ctx, memberUuid: string): Promise<{ userId: number }> {
  const ctx = await requireAdmin(anyCtx);
  const invitation = await openInvitation(ctx, memberUuid);
  if (invitation.revoked_at) return { userId: invitation.user_id };
  await withTx(ctx, async (tx, emit) => {
    await tx('invitations').where({ id: invitation.id }).update({ revoked_at: new Date(), updated_at: new Date() });
    emit('household.changed', {});
  });
  return { userId: invitation.user_id };
}

type ByToken = Stored & {
  household: string;
  email: string | null;
  first_name: string;
};

async function byToken(token: string, tx: Knex | Knex.Transaction = db, lock = false): Promise<ByToken> {
  const query = tx('invitations')
    .join('tenants', 'tenants.id', 'invitations.tenant_id')
    .join('users', 'users.id', 'invitations.user_id')
    .where('invitations.token_hash', hashToken(token))
    .first(
      'invitations.id',
      'invitations.tenant_id',
      'invitations.user_id',
      'invitations.expires_at',
      'invitations.accepted_at',
      'invitations.revoked_at',
      'tenants.name as household',
      'users.email',
      'users.first_name'
    );
  const row = (await (lock ? query.forUpdate() : query)) as ByToken | undefined;
  if (!row) throw new NotFoundError('Invitation not found');
  return row;
}

/** POST /api/auth/invitation (no login): what a link is for, and whether it can be used. */
export async function lookupInvitation(token: string): Promise<InvitationInfo> {
  const row = await byToken(token);
  const status = statusOf(row);
  const open = status === 'pending';
  return {
    status,
    household: row.household,
    email: open ? row.email : null,
    first_name: open ? row.first_name : null,
    expires_at: row.expires_at === null ? null : iso(row.expires_at)
  };
}

/**
 * POST /api/auth/invitation/accept (no login): the member chooses a password and can sign
 * in from now on. Returns the user, for the route to start a session as after a login.
 */
export async function acceptInvitation(input: InvitationAccept): Promise<{ userId: number; tenantId: number }> {
  validatePassword(input.password);
  const passwordHash = await hashPassword(input.password);
  const first = await byToken(input.token);
  return withTx(systemCtx(first.tenant_id), async (tx, emit) => {
    // Locked, so a link cannot be used twice at the same time.
    const row = await byToken(input.token, tx, true);
    const status = statusOf(row);
    if (status === 'expired') throw new ConflictError('The invitation has expired');
    if (status === 'revoked') throw new ConflictError('The invitation has been withdrawn');
    if (status === 'accepted') throw new ConflictError('The invitation has already been used');
    await tx('users').where({ id: row.user_id }).update({
      password_hash: passwordHash,
      is_active: true,
      must_change_password: false,
      last_login_at: new Date()
    });
    await tx('invitations').where({ id: row.id }).update({ accepted_at: new Date(), updated_at: new Date() });
    emit('household.changed', {});
    return { userId: row.user_id, tenantId: row.tenant_id };
  });
}
