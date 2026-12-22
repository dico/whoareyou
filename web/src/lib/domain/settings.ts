// The settings sections: the hub shows them as tiles, each in its own colour, and on a
// computer the settings pages show them as a menu beside the page. The household and its
// members, the family portal (Gjesteportal) and AI access are for admins; circles, labels,
// the bin, clean-up (Opprydding) and export for whoever the household's roles let
// (lib/domain/permissions.ts); system administration for system admins. The photo book and
// the MomentGarden import have no page yet (phase 8).
import type { Component } from 'svelte';
import Bell from '@lucide/svelte/icons/bell';
import Bot from '@lucide/svelte/icons/bot';
import DoorOpen from '@lucide/svelte/icons/door-open';
import House from '@lucide/svelte/icons/house';
import Puzzle from '@lucide/svelte/icons/puzzle';
import Server from '@lucide/svelte/icons/server';
import DatabaseBackup from '@lucide/svelte/icons/database-backup';
import ShieldCheck from '@lucide/svelte/icons/shield-check';
import Sparkles from '@lucide/svelte/icons/sparkles';
import Tags from '@lucide/svelte/icons/tags';
import Trash2 from '@lucide/svelte/icons/trash-2';
import Tv from '@lucide/svelte/icons/tv';
import UserRound from '@lucide/svelte/icons/user-round';
import UsersRound from '@lucide/svelte/icons/users-round';
import type { HouseholdRole, PermissionAction, Permissions } from '#contracts';
import type { MessageKey } from '#lib/i18n/i18n.svelte.ts';
import { allowed } from './permissions.ts';
import type { TileColour } from '#lib/ui/tile.ts';

export type SettingsPath =
  | '/profile'
  | '/settings/notifications'
  | '/settings/security'
  | '/settings/signage'
  | '/settings/extension'
  | '/settings/ai-access'
  | '/settings/household'
  | '/settings/portal'
  | '/settings/circles'
  | '/settings/labels'
  | '/settings/trash'
  | '/settings/cleanup'
  | '/settings/export'
  | '/settings/system';

export type SettingsSection = {
  path: SettingsPath;
  label: MessageKey;
  desc: MessageKey;
  icon: Component;
  /** The colour of its tile on the hub. */
  tone: TileColour;
  /** Only admins (the server says no to others too). */
  admin?: boolean;
  /** Only those whose role may do this here (the server says no to others too). */
  permission?: PermissionAction;
  /** Only system admins, whatever their role here (the server says no to others too). */
  system?: boolean;
};

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    path: '/profile',
    label: 'account.sections.profile',
    desc: 'account.sections.profileDesc',
    icon: UserRound,
    tone: 'blue'
  },
  {
    path: '/settings/notifications',
    label: 'account.sections.notifications',
    desc: 'account.sections.notificationsDesc',
    icon: Bell,
    tone: 'orange'
  },
  {
    path: '/settings/security',
    label: 'account.sections.security',
    desc: 'account.sections.securityDesc',
    icon: ShieldCheck,
    tone: 'green'
  },
  {
    path: '/settings/signage',
    label: 'signage.settingsCardLabel',
    desc: 'signage.desc',
    icon: Tv,
    tone: 'teal',
    admin: true
  },
  {
    path: '/settings/extension',
    label: 'extension.title',
    desc: 'extension.desc',
    icon: Puzzle,
    tone: 'pink'
  },
  {
    path: '/settings/ai-access',
    label: 'apiTokens.title',
    desc: 'apiTokens.cardDesc',
    icon: Bot,
    tone: 'purple',
    admin: true
  },
  {
    path: '/settings/household',
    label: 'household.pageTitle',
    desc: 'household.pageDesc',
    icon: House,
    tone: 'teal',
    admin: true
  },
  {
    path: '/settings/portal',
    label: 'portalAdmin.title',
    desc: 'portalAdmin.desc',
    icon: DoorOpen,
    tone: 'blue',
    admin: true
  },
  {
    path: '/settings/circles',
    label: 'circles.title',
    desc: 'circles.cardDesc',
    icon: UsersRound,
    tone: 'pink',
    permission: 'circles.manage'
  },
  {
    path: '/settings/labels',
    label: 'labels.title',
    desc: 'labels.sectionDesc',
    icon: Tags,
    tone: 'orange',
    permission: 'labels.manage'
  },
  {
    path: '/settings/trash',
    label: 'household.trashTitle',
    desc: 'household.trashSectionDesc',
    icon: Trash2,
    tone: 'purple',
    permission: 'cleanup'
  },
  {
    path: '/settings/cleanup',
    label: 'cleanup.title',
    desc: 'cleanup.cardDesc',
    icon: Sparkles,
    tone: 'green',
    permission: 'cleanup'
  },
  {
    path: '/settings/export',
    label: 'export.title',
    desc: 'export.desc',
    icon: DatabaseBackup,
    tone: 'blue',
    permission: 'export'
  },
  {
    path: '/settings/system',
    label: 'system.title',
    desc: 'system.desc',
    icon: Server,
    tone: 'purple',
    system: true
  }
];

type Who = { role: HouseholdRole; is_system_admin?: boolean } | undefined;

/**
 * An admin of the active household. Households are watertight: being a system admin gives
 * nothing here (the server says the same).
 */
export function isAdmin(user: Who): boolean {
  return user?.role === 'admin';
}

/** The sections this user has. Until the user is known, the ones everybody has. */
export function sectionsFor(user: Who, permissions?: Permissions): SettingsSection[] {
  return SETTINGS_SECTIONS.filter(
    (s) =>
      (!s.admin || isAdmin(user)) &&
      (!s.permission || allowed(permissions, s.permission)) &&
      (!s.system || user?.is_system_admin === true)
  );
}

/** «Inntil jeg slår av» is sent as 50 years; anything past 5 years is shown as that (as v1). */
export const SENSITIVE_FOREVER_MINUTES = 60 * 24 * 365 * 50;
const FIVE_YEARS_MS = 5 * 365 * 24 * 60 * 60 * 1000;

export type SensitiveDuration = '240' | 'midnight' | '10080' | 'forever';

/** Minutes until the chosen end, counted from `now`. */
export function sensitiveMinutes(choice: SensitiveDuration, now = new Date()): number {
  if (choice === 'forever') return SENSITIVE_FOREVER_MINUTES;
  if (choice === 'midnight') {
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    return Math.max(1, Math.round((midnight.getTime() - now.getTime()) / 60_000));
  }
  return Number(choice);
}

export function sensitiveIsForever(until: string | null, now = Date.now()): boolean {
  return until !== null && new Date(until).getTime() - now > FIVE_YEARS_MS;
}

/** Sensitive content shows on this device now (the backend's rule: on, and the end is ahead). */
export function sensitiveModeOn(
  user: { show_sensitive: boolean; sensitive_until: string | null } | null | undefined,
  now = Date.now()
): boolean {
  return Boolean(
    user?.show_sensitive && user.sensitive_until && new Date(user.sensitive_until).getTime() > now
  );
}
