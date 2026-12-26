// Who is in the household: members with login, and members without (children), each
// linked to a person (tenant_members.linked_contact_id, per household). Only the
// household's admins list, invite and change them (household.ts, requireAdmin), with
// v1's rules: nobody deactivates themselves and the only admin cannot step down. Each
// household has its own role for a member (household.ts, roleIn); everything else about a
// member is changed in their home household. An invitation is the only way in: open
// registration is off unless a system admin turns it on (registration.ts), and an
// invitation by link (invitations.ts) lasts as long as the admin chose.
//
// The only code besides account.ts (your own account) and v1's login and registration
// that writes users and tenant_members (domain/ownership.ts). v1's routes call it.
// Changes reach the household through 'household.changed', and the member's own
// screens through 'account.changed'. E-mails are sent after the commit, and never
// through the event bus: the welcome e-mail holds the password.
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  HouseholdInvite,
  HouseholdInvited,
  HouseholdMemberChanges,
  HouseholdMembers,
  HouseholdRole,
  MemberAccount,
  PersonWithPhoto
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { sendEmail } from '../../services/email.js';
import { checkPassword, generatedPassword, hashPassword, unusablePasswordHash } from '../../utils/passwords.js';
import { validateEmail, validatePassword } from '../../utils/validation.js';
import { visibleContacts } from '../contacts/access.ts';
import { insertContact } from '../contacts/service.ts';
import type { UserCtx } from './account.ts';
import { NO_PENDING_SIGN_IN, tellOldAddress } from './email-change.ts';
import { requireAdmin, roleIn } from './household.ts';
import { createInvitation, invitationStatus, sendInvitation, type InvitationRow } from './invitations.ts';

const photo = (table: string) =>
  db.raw(
    `(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = ${table}.id AND cp.is_primary = true LIMIT 1) as avatar`
  );
const iso = (d: Date | string) => new Date(d).toISOString();

type MemberRow = {
  user_id: number;
  home_tenant_id: number;
  uuid: string;
  email: string | null;
  first_name: string;
  last_name: string | null;
  role: HouseholdRole;
  membership_role: HouseholdRole | null;
  is_active: number | boolean;
  is_system_admin: number | boolean;
  totp_enabled: number | boolean;
  last_login_at: Date | string | null;
  created_at: Date | string;
  linked_contact_id: number | null;
  linked_contact_uuid: string | null;
  linked_contact_first_name: string | null;
  linked_contact_last_name: string | null;
  avatar: string | null;
} & InvitationRow;

/** GET /api/auth/members: everyone in the household, by first name. */
export async function listMembers(anyCtx: Ctx): Promise<HouseholdMembers> {
  const ctx = await requireAdmin(anyCtx);
  const rows = (await db('users')
    .join('tenant_members', function () {
      this.on('users.id', 'tenant_members.user_id').andOn('tenant_members.tenant_id', '=', db.raw('?', [ctx.tenantId]));
    })
    .leftJoin('contacts', 'tenant_members.linked_contact_id', 'contacts.id')
    .leftJoin('invitations', function () {
      this.on('invitations.user_id', 'users.id').andOn('invitations.tenant_id', 'tenant_members.tenant_id');
    })
    .select(
      'users.id as user_id',
      'users.tenant_id as home_tenant_id',
      'users.uuid',
      'users.email',
      'users.first_name',
      'users.last_name',
      'users.role',
      'tenant_members.role as membership_role',
      'users.is_active',
      'users.is_system_admin',
      'users.totp_enabled',
      'users.last_login_at',
      'users.created_at',
      'tenant_members.linked_contact_id',
      'contacts.uuid as linked_contact_uuid',
      'contacts.first_name as linked_contact_first_name',
      'contacts.last_name as linked_contact_last_name',
      photo('contacts'),
      'invitations.expires_at as invitation_expires_at',
      'invitations.sent_at as invitation_sent_at',
      'invitations.accepted_at as invitation_accepted_at',
      'invitations.revoked_at as invitation_revoked_at'
    )
    .orderBy('users.first_name')) as MemberRow[];

  const linked = rows.flatMap((m) => (m.linked_contact_id === null ? [] : [m.linked_contact_id]));
  const members: MemberAccount[] = [];
  for (const m of rows) {
    const home = m.home_tenant_id === ctx.tenantId;
    const member: MemberAccount = {
      uuid: m.uuid,
      email: m.email,
      first_name: m.first_name,
      last_name: m.last_name,
      role: home ? m.role : (m.membership_role ?? 'member'),
      is_active: Boolean(m.is_active),
      is_system_admin: Boolean(m.is_system_admin),
      totp_enabled: Boolean(m.totp_enabled),
      last_login_at: m.last_login_at === null ? null : iso(m.last_login_at),
      created_at: iso(m.created_at),
      managed_here: home,
      linked_contact_uuid: m.linked_contact_uuid,
      linked_contact_first_name: m.linked_contact_first_name,
      linked_contact_last_name: m.linked_contact_last_name,
      avatar: m.avatar,
      invitation: invitationStatus(m)
    };
    if (m.linked_contact_id === null) {
      const suggested = await suggestPerson(ctx, m, linked);
      if (suggested) member.suggested_contact = suggested;
    }
    members.push(member);
  }
  return { members };
}

/**
 * A person a member without one could be linked to: one with their e-mail as a contact
 * field, or else one with exactly their name. Only people the admin can see, and nobody
 * already linked to a member.
 */
async function suggestPerson(ctx: UserCtx, m: MemberRow, linked: number[]): Promise<PersonWithPhoto | undefined> {
  const pick = async (q: Knex.QueryBuilder) =>
    (await q
      .modify(visibleContacts(ctx))
      .whereNotIn('contacts.id', linked)
      .first('contacts.uuid', 'contacts.first_name', 'contacts.last_name', photo('contacts'))) as
      | PersonWithPhoto
      | undefined;
  if (m.email) {
    const emailType = (await db('contact_field_types').where({ name: 'email', is_system: true }).first('id')) as
      | { id: number }
      | undefined;
    if (emailType) {
      const byEmail = await pick(
        db('contacts')
          .join('contact_fields', 'contacts.id', 'contact_fields.contact_id')
          .where('contact_fields.field_type_id', emailType.id)
          .where('contact_fields.value', 'like', m.email)
      );
      if (byEmail) return byEmail;
    }
  }
  return pick(
    db('contacts')
      .where('contacts.first_name', m.first_name)
      .where((w) => (m.last_name ? w.where('contacts.last_name', m.last_name) : w.whereNull('contacts.last_name')))
  );
}

/** A person the admin can see, not linked to another member of the household; else 404 or 409. */
async function personToLink(ctx: UserCtx, uuid: string, memberId: number | null) {
  const person = (await db('contacts')
    .modify(visibleContacts(ctx))
    .where('contacts.uuid', uuid)
    .first('contacts.id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name')) as
    | { id: number; uuid: string; first_name: string; last_name: string | null }
    | undefined;
  if (!person) throw new NotFoundError('Contact not found');
  const taken = await db('tenant_members')
    .where({ tenant_id: ctx.tenantId, linked_contact_id: person.id })
    .modify((q) => {
      if (memberId !== null) q.whereNot('user_id', memberId);
    })
    .first('id');
  if (taken) throw new ConflictError('Contact is already linked to another member');
  return person;
}

export type Invited = HouseholdInvited & {
  /** For the audit log. */
  audit: { userId: number; email: string | null; role: HouseholdRole; loginEnabled: boolean };
};

/**
 * POST /api/auth/invite: a new member with login, or without (a child). They get a person
 * of their own, or `contact_uuid` links one who is already there.
 * With login by link (v2): no password yet; the e-mail has a link where they choose one,
 * which lasts as long as the admin chose, and the member stays inactive until then.
 * With login the v1 way: a password (made when left out), which `send_email` sends once;
 * they must change it at the first login.
 */
export async function inviteMember(anyCtx: Ctx, input: HouseholdInvite): Promise<Invited> {
  const ctx = await requireAdmin(anyCtx);
  const loginEnabled = input.login_enabled !== false;
  const byLink = loginEnabled && input.by_link === true;
  let email: string | null = null;
  let password: string | null = null;
  if (loginEnabled) {
    if (!input.email) throw new ValidationError('email is required', { email: 'email is required' });
    email = validateEmail(input.email) as string;
    if (await db('users').where({ email }).first('id')) {
      throw new ConflictError('Email already registered');
    }
    if (!byLink) {
      password = input.password || generatedPassword();
      validatePassword(password);
    }
  }
  const person = input.contact_uuid ? await personToLink(ctx, input.contact_uuid, null) : null;
  const firstName = input.first_name || person?.first_name || '';
  const lastName = input.last_name || person?.last_name || '';
  if (!firstName) throw new ValidationError('first_name is required', { first_name: 'first_name is required' });
  const role: HouseholdRole = input.role ?? 'member';
  const passwordHash = password ? await hashPassword(password) : await unusablePasswordHash();
  const uuid = randomUUID();

  const { userId, invitation } = await withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('users').insert({
      uuid,
      tenant_id: ctx.tenantId,
      email,
      password_hash: passwordHash,
      first_name: firstName,
      last_name: lastName,
      role,
      language: input.language || 'en',
      is_active: loginEnabled && !byLink,
      must_change_password: loginEnabled && !byLink && Boolean(input.send_email)
    })) as [number];
    const contactId =
      person?.id ?? (await insertContact(tx, emit, ctx, { first_name: firstName, last_name: lastName || null })).id;
    await tx('tenant_members').insert({ user_id: id, tenant_id: ctx.tenantId, role, linked_contact_id: contactId });
    const made = byLink
      ? await createInvitation(tx, { tenantId: ctx.tenantId, userId: id, invitedBy: ctx.userId, days: input.expires_in_days })
      : null;
    emit('household.changed', {});
    return { userId: id, invitation: made };
  });

  const member = { uuid, email, first_name: firstName, last_name: lastName, role, is_active: loginEnabled && !byLink };
  const audit = { userId, email, role, loginEnabled };
  if (invitation && email) {
    const sent = await sendInvitation(ctx.tenantId, {
      to: email,
      firstName,
      token: invitation.token,
      expiresAt: invitation.expiresAt,
      language: input.language
    });
    return { member, invite_link: sent.link, email_sent: sent.sent, audit };
  }
  if (loginEnabled && input.send_email && email && password) {
    void welcome(ctx, { to: email, firstName, password });
  }
  return { member, audit };
}

/**
 * The sign-in of a member (password, e-mail, two-factor, login on or off) opens every
 * household they are in. So an admin here may change it only when that gives them nothing
 * they do not have: never for a system admin (unless the admin is one too), and never for
 * an admin of another household unless the admin is admin there too (or a system admin).
 */
async function mayTakeOver(ctx: UserCtx, memberId: number): Promise<void> {
  const caller = (await db('users').where({ id: ctx.userId }).first('is_system_admin')) as
    | { is_system_admin: number | boolean }
    | undefined;
  if (caller?.is_system_admin) return;
  const target = (await db('users').where({ id: memberId }).first('is_system_admin')) as {
    is_system_admin: number | boolean;
  };
  if (target.is_system_admin) throw new ForbiddenError('Only a system admin can change the sign-in of a system admin');
  // Only members at home here get this far (updateMember), so every other household is a membership.
  const elsewhere = (await db('tenant_members')
    .where({ user_id: memberId })
    .whereNot({ tenant_id: ctx.tenantId })
    .select('tenant_id')) as { tenant_id: number }[];
  for (const { tenant_id: tenantId } of elsewhere) {
    if ((await roleIn(memberId, tenantId)) !== 'admin') continue;
    if ((await roleIn(ctx.userId, tenantId)) !== 'admin') {
      throw new ForbiddenError('This member is an admin of another household');
    }
  }
}

/**
 * What changed for the audit log (never the password itself). `role`: the new role here, when
 * it changed (a new admin is a security alert, events/subscribers/security-alerts.ts).
 */
export type MemberChanged = { userId: number; uuid: string; changed: string[]; role?: string };

/** Only the role and the linked person belong to the membership; the rest is the member's own. */
const PER_HOUSEHOLD = new Set(['role', 'linked_contact_uuid']);

/**
 * PUT /api/auth/members/:uuid: name, e-mail (sign-in), a new password (signs them out
 * everywhere), role, login on or off, the linked person, and turning off two-factor (with
 * the admin's own password). The admin's own e-mail and password need it too, as on their own
 * page (account.ts). The role (in this household) and the linked person are
 * changed for anyone in the household; the rest only for members whose home it is.
 */
export async function updateMember(anyCtx: Ctx, uuid: string, patch: HouseholdMemberChanges): Promise<MemberChanged> {
  const ctx = await requireAdmin(anyCtx);
  const member = (await db('users')
    .join('tenant_members', 'tenant_members.user_id', 'users.id')
    .where({ 'users.uuid': uuid, 'tenant_members.tenant_id': ctx.tenantId })
    .first(
      'users.id',
      'users.uuid',
      'users.role',
      'users.tenant_id',
      'users.email',
      'users.first_name',
      'users.is_active',
      'tenant_members.role as membership_role'
    )) as
    | {
        id: number;
        uuid: string;
        role: string;
        tenant_id: number;
        email: string | null;
        first_name: string;
        is_active: number | boolean;
        membership_role: string | null;
      }
    | undefined;
  if (!member) throw new NotFoundError('Member not found');
  const home = member.tenant_id === ctx.tenantId;
  const asked = Object.entries(patch).filter(([, v]) => v !== undefined).map(([k]) => k);
  if (!home && asked.some((k) => !PER_HOUSEHOLD.has(k))) {
    throw new ForbiddenError('This member is changed in their own household');
  }
  const roleHere = home ? member.role : (member.membership_role ?? 'member');
  const self = member.id === ctx.userId;
  if (self && patch.is_active === false) throw new AppError('Cannot deactivate yourself', 400);

  const changes: Record<string, unknown> = {};
  if (patch.first_name !== undefined) changes.first_name = patch.first_name;
  if (patch.last_name !== undefined) changes.last_name = patch.last_name;
  if (patch.email !== undefined) {
    const email = patch.email ? (validateEmail(patch.email) as string) : null;
    if (email && (await db('users').where({ email }).whereNot({ id: member.id }).first('id'))) {
      throw new ConflictError('Email already in use');
    }
    changes.email = email;
  }
  if (patch.password) {
    validatePassword(patch.password);
    changes.password_hash = await hashPassword(patch.password);
  }
  // At home the role is users.role, which v1 reads (household.ts, roleIn).
  if (patch.role !== undefined && home) changes.role = patch.role;
  if (patch.is_active !== undefined) changes.is_active = patch.is_active;
  // The sign-in itself (an unchanged e-mail or the same login state, as a form sends them, is no change).
  const signIn =
    Boolean(patch.password) ||
    Boolean(patch.reset_2fa) ||
    ('email' in changes && changes.email !== member.email) ||
    ('is_active' in changes && Boolean(changes.is_active) !== Boolean(member.is_active));
  if (signIn && !self) await mayTakeOver(ctx, member.id);
  const newEmail = 'email' in changes && changes.email !== member.email;
  if (newEmail) Object.assign(changes, NO_PENDING_SIGN_IN);
  if (self && (newEmail || patch.password)) {
    const own = (await db('users').where({ id: ctx.userId }).first('password_hash')) as { password_hash: string };
    if (!patch.admin_password || !(await checkPassword(patch.admin_password, own.password_hash))) {
      const message = patch.admin_password ? 'Wrong password' : 'Your password is required';
      throw new ValidationError(message, { admin_password: message });
    }
  }

  let linkTo: number | null | undefined;
  if (patch.linked_contact_uuid !== undefined) {
    linkTo = patch.linked_contact_uuid ? (await personToLink(ctx, patch.linked_contact_uuid, member.id)).id : null;
  }

  if (patch.reset_2fa) {
    if (!patch.admin_password) throw new AppError('Your password is required to reset 2FA', 400);
    const admin = (await db('users').where({ id: ctx.userId }).first('password_hash')) as { password_hash: string };
    if (!(await checkPassword(patch.admin_password, admin.password_hash))) {
      throw new AppError('Invalid admin password', 401);
    }
    changes.totp_enabled = false;
    changes.totp_secret = null;
    changes.totp_backup_codes = null;
  }

  await withTx(ctx, async (tx, emit) => {
    // The only admin cannot step down. Counted with the admins locked, so two admins
    // stepping down at the same time cannot leave the household without one.
    if (self && patch.role !== undefined && patch.role !== 'admin' && roleHere === 'admin') {
      const admins = await tx('tenant_members')
        .join('users', 'users.id', 'tenant_members.user_id')
        .where('tenant_members.tenant_id', ctx.tenantId)
        .where('users.is_active', true)
        .where((w) =>
          w
            .where((home) => home.whereRaw('users.tenant_id = tenant_members.tenant_id').where('users.role', 'admin'))
            .orWhere((away) =>
              away.whereRaw('users.tenant_id <> tenant_members.tenant_id').where('tenant_members.role', 'admin')
            )
        )
        .forUpdate()
        .select('users.id');
      if (admins.length <= 1) throw new AppError('Cannot demote the only administrator', 400);
    }
    if (Object.keys(changes).length) await tx('users').where({ id: member.id }).update(changes);
    const membership = tx('tenant_members').where({ user_id: member.id, tenant_id: ctx.tenantId });
    // The membership's role is the role here (at home it follows users.role).
    if (patch.role !== undefined) await membership.clone().update({ role: patch.role });
    if (linkTo !== undefined) await membership.clone().update({ linked_contact_id: linkTo });
    // A new password, or login turned off, signs them out everywhere. Turned off, the sessions
    // must be ended (not only refused while the account is off): turning login on again
    // would otherwise bring every old session back.
    if (patch.password || patch.is_active === false) {
      await tx('sessions').where({ user_id: member.id, is_active: true }).update({ is_active: false });
    }
    emit('household.changed', {});
    emit('account.changed', { userId: member.id });
  });

  if (newEmail && member.is_active) void tellOldAddress(member.id, member.email, changes.email as string | null);
  const to = (changes.email as string | null | undefined) ?? member.email;
  if (patch.password && to) void notice(to, member.first_name, 'password');
  if (patch.reset_2fa && to) void notice(to, member.first_name, 'two-factor');

  const changed = Object.keys(changes).filter((k) => k !== 'password_hash' && !(k in NO_PENDING_SIGN_IN));
  if (patch.role !== undefined && !home) changed.push('role');
  if (patch.password) changed.push('password');
  if (patch.reset_2fa) changed.push('reset_2fa');
  if (linkTo !== undefined) changed.push('linked_contact');
  const newRole = patch.role !== undefined && patch.role !== roleHere ? { role: patch.role } : {};
  return { userId: member.id, uuid: member.uuid, changed, ...newRole };
}

// ── E-mail ──────────────────────────────────────────────────────────────────

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** The welcome e-mail with the password, as v1. The link goes to the app's front page and its login. */
async function welcome(ctx: UserCtx, m: { to: string; firstName: string; password: string }): Promise<void> {
  try {
    const tenant = (await db('tenants').where({ id: ctx.tenantId }).first('name')) as { name: string };
    const appUrl = process.env.CORS_ORIGIN || 'http://whoareyou.local';
    const [name, household, email, password] = [m.firstName, tenant.name, m.to, m.password].map(escapeHtml);
    await sendEmail({
      to: m.to,
      subject: `Welcome to WhoareYou — ${tenant.name}`,
      text: [
        `Hi ${m.firstName},`,
        '',
        `You have been added to "${tenant.name}" on WhoareYou.`,
        '',
        `Email: ${m.to}`,
        `Password: ${m.password}`,
        '',
        `Log in at: ${appUrl}`,
        '',
        'Please change your password after your first login.'
      ].join('\n'),
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto">
          <h2 style="color:#1C1C1E">Welcome to WhoareYou</h2>
          <p>Hi ${name},</p>
          <p>You have been added to <strong>${household}</strong>.</p>
          <table style="border-collapse:collapse;margin:16px 0">
            <tr><td style="padding:4px 12px 4px 0;color:#8E8E93">Email</td><td style="padding:4px 0">${email}</td></tr>
            <tr><td style="padding:4px 12px 4px 0;color:#8E8E93">Password</td><td style="padding:4px 0"><code>${password}</code></td></tr>
          </table>
          <p><a href="${escapeHtml(appUrl)}" style="color:#007AFF">Log in to WhoareYou</a></p>
          <p style="color:#8E8E93;font-size:13px">Please change your password after your first login.</p>
        </div>
      `,
      attachments: undefined
    });
  } catch (err) {
    console.error('Failed to send welcome email:', (err as Error).message);
  }
}

/** Tells the member an admin changed their password or turned off two-factor (never the password). */
async function notice(to: string, firstName: string, what: 'password' | 'two-factor'): Promise<void> {
  const name = escapeHtml(firstName);
  const mail =
    what === 'password'
      ? {
          subject: 'WhoareYou — Your password has been changed',
          text: `Hi ${firstName},\n\nYour password has been changed by an administrator.\n\nIf this was not expected, please contact your administrator immediately.\n\nYou have been logged out of all sessions and will need to log in again with your new password.`,
          html: `<p>Hi ${name},</p><p>Your password has been changed by an administrator.</p><p><strong>If this was not expected, contact your administrator immediately.</strong></p><p>You have been logged out of all sessions and will need to log in again.</p>`
        }
      : {
          subject: 'WhoareYou — Two-factor authentication disabled',
          text: `Hi ${firstName},\n\nTwo-factor authentication has been disabled on your account by an administrator.\n\nIf this was not expected, please contact your administrator immediately.\n\nYou can re-enable 2FA in your profile settings.`,
          html: `<p>Hi ${name},</p><p>Two-factor authentication has been disabled on your account by an administrator.</p><p><strong>If this was not expected, contact your administrator immediately.</strong></p><p>You can re-enable 2FA in your profile settings.</p>`
        };
  await sendEmail({ to, ...mail, attachments: undefined }).catch(() => {});
}
