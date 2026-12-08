// The household's members as admins see them (settings/household): what state each is in,
// what can be done with them, and how long an invitation link lasts.
import type { MemberAccount } from '#contracts';
import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';

/** What the member's line says first. */
export type MemberState = 'invited' | 'expired' | 'revoked' | 'noLogin' | 'inactive' | 'active';

export function memberState(m: MemberAccount): MemberState {
  if (m.invitation) {
    return m.invitation.status === 'pending' ? 'invited' : m.invitation.status;
  }
  if (!m.email) return 'noLogin';
  return m.is_active ? 'active' : 'inactive';
}

/** How long a new invitation link lasts: days, or null for no expiry (the server's 1–365). */
export const INVITE_LIFETIMES = ['7', '30', 'never'] as const;
export type InviteLifetime = (typeof INVITE_LIFETIMES)[number];

export function lifetimeDays(choice: InviteLifetime): number | null {
  return choice === 'never' ? null : Number(choice);
}

const LIFETIME_LABELS: Record<InviteLifetime, MessageKey> = {
  '7': 'household.days7',
  '30': 'household.days30',
  never: 'household.noExpiry'
};

/** The choices for the Segmented in the invitation sheets. */
export function lifetimeOptions(): { value: InviteLifetime; label: string }[] {
  return INVITE_LIFETIMES.map((value) => ({ value, label: t(LIFETIME_LABELS[value]) }));
}

/** Sign-in can be turned on or off here: at home, with an e-mail, not invited, not yourself. */
export function canToggleLogin(m: MemberAccount, selfUuid: string | undefined): boolean {
  return m.managed_here && Boolean(m.email) && !m.invitation && m.uuid !== selfUuid;
}

/** The token from an invitation link (after #), or '' when there is none. */
export function tokenFromHash(hash: string): string {
  return decodeURIComponent(hash.replace(/^#/, '')).trim();
}

const RANK = { admin: 0, member: 1, limited: 2 } as const;

/** Admins first, then members, then limited members, each by first name, as on a class list. */
export function sortMembers(members: readonly MemberAccount[]): MemberAccount[] {
  return [...members].sort(
    (a, b) => RANK[a.role] - RANK[b.role] || a.first_name.localeCompare(b.first_name, 'nb')
  );
}
