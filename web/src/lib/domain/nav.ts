import type { Component } from 'svelte';
import { resolve } from '$app/paths';
import House from '@lucide/svelte/icons/house';
import Users from '@lucide/svelte/icons/users';
import Network from '@lucide/svelte/icons/network';
import CalendarDays from '@lucide/svelte/icons/calendar-days';
import Images from '@lucide/svelte/icons/images';
import UsersRound from '@lucide/svelte/icons/users-round';
import MapIcon from '@lucide/svelte/icons/map';
import Gift from '@lucide/svelte/icons/gift';
import MessageCircle from '@lucide/svelte/icons/message-circle';
import Camera from '@lucide/svelte/icons/camera';
import UserPlus from '@lucide/svelte/icons/user-plus';
import BellPlus from '@lucide/svelte/icons/bell-plus';
import CalendarHeart from '@lucide/svelte/icons/calendar-heart';
import type { MessageKey } from '#lib/i18n/i18n.svelte.ts';

export type NavItem = {
  /** Path without the /v2 base. v2 keeps v1's paths so links survive the switch. */
  path: string;
  label: MessageKey;
  icon: Component;
  /**
   * In the phone's bottom bar: always, only outside the gift season, or only in it (see
   * inBottomBar). The rest live under "Mer".
   */
  bottom?: 'always' | 'offSeason' | 'season';
};

/**
 * Main menu, decided in docs/v2-plan.md §10 (2026-12-03). In November and December Gaver
 * takes Minner's place in the bottom bar, and Minner moves under "Mer" (§10, 2026-12-05).
 */
export const NAV: NavItem[] = [
  { path: '/', label: 'shell.nav.home', icon: House, bottom: 'always' },
  { path: '/contacts', label: 'shell.nav.people', icon: Users, bottom: 'always' },
  { path: '/tree', label: 'shell.nav.tree', icon: Network },
  { path: '/memories', label: 'shell.nav.memories', icon: Images, bottom: 'offSeason' },
  { path: '/upcoming', label: 'shell.nav.upcoming', icon: CalendarDays },
  { path: '/groups', label: 'shell.nav.groups', icon: UsersRound },
  { path: '/map', label: 'shell.nav.map', icon: MapIcon },
  { path: '/gifts', label: 'shell.nav.gifts', icon: Gift, bottom: 'season' }
];

/** November and December, when Christmas is planned. */
export function isGiftSeason(now: Date): boolean {
  return now.getMonth() >= 10;
}

/** Whether the item is in the phone's bottom bar on this day (+ and "Mer" always are). */
export function inBottomBar(item: NavItem, now: Date): boolean {
  if (item.bottom === 'always') return true;
  if (item.bottom === 'season') return isGiftSeason(now);
  if (item.bottom === 'offSeason') return !isGiftSeason(now);
  return false;
}

export const MORE_PATH = '/more';
export const NOTIFICATIONS_PATH = '/notifications';
export const SETTINGS_PATH = '/settings';
export const PROFILE_PATH = '/profile';
/** The style guide (plan §4.6): every component in every state. */
export const STYLE_GUIDE_PATH = '/_ui';
/** v2's sign-in screen at its own address; it is also shown on any page while signed out. */
export const SIGN_IN_PATH = '/login';
/** Where the link in an invitation e-mail leads (backend domain/auth/invitations.ts). */
export const INVITE_PATH = '/invite';
/** Where the link in a «Glemt passordet?» e-mail leads (backend domain/auth/password-reset.ts). */
export const RESET_PASSWORD_PATH = '/reset-password';
/** Pages shown without the app's menus: nobody is signed in on them yet. */
export const BARE_PATHS: readonly string[] = [SIGN_IN_PATH, INVITE_PATH, RESET_PASSWORD_PATH];

/**
 * Pages for anyone with a link, without a login and without the app around them: a shared
 * wishlist (/w/<token>, routes/(public)) and the TV screen of Infoskjerm (/signage/<token>).
 */
export function isPublicPath(path: string): boolean {
  return path.startsWith('/w/') || path.startsWith('/signage/');
}

/** A sheet the + sheet opens where you are (QuickAdd), instead of going to a page. */
export type QuickAddSheet = 'person' | 'reminder' | 'event';

export type AddAction = {
  label: MessageKey;
  icon: Component;
} & (
  | { /** A page that opens its form (a path, may have a query). */ v2: string }
  | { /** Opened over the page you are on. */ sheet: QuickAddSheet }
);

/** The + sheet (design A, «Rask registrering på mobil»). */
export const ADD_ACTIONS: AddAction[] = [
  { label: 'shell.add.post', icon: MessageCircle, v2: '/?compose=post' },
  { label: 'shell.add.photos', icon: Camera, v2: '/?compose=photos' },
  { label: 'shell.add.gift', icon: Gift, v2: '/gifts?add=gift' },
  { label: 'shell.add.person', icon: UserPlus, sheet: 'person' },
  { label: 'shell.add.reminder', icon: BellPlus, sheet: 'reminder' },
  { label: 'shell.add.event', icon: CalendarHeart, sheet: 'event' }
];

/** True when `path` (without base) belongs to the nav item, e.g. /contacts/abc → Personer. */
export function isCurrent(item: { path: string }, path: string): boolean {
  if (item.path === '/') return path === '/';
  return path === item.path || path.startsWith(item.path + '/');
}

/** v1 has no page for these v2 paths; the "open in v1" link goes here instead. */
const V1_FALLBACK: Record<string, string> = {
  '/tree': '/contacts',
  '/more': '/',
  '/notifications': '/',
  '/settings/security': '/profile',
  '/settings/household': '/admin/tenant',
  '/settings/household/security': '/admin/tenant',
  '/settings/trash': '/admin/trash',
  '/settings/cleanup': '/admin/duplicates',
  '/settings/signage': '/admin/signage',
  '/settings/circles': '/admin/tenant',
  '/settings/labels': '/admin/labels',
  '/settings/export': '/admin/export-data',
  // v1's /admin/system and /admin/security send people here; its settings page has the tile.
  '/settings/system': '/settings',
  '/_ui': '/'
};

/** Same page in v1. Only works while v1 is at / (until the switch in phase 7). */
export function v1Href(path: string): string {
  const first = '/' + (path.split('/')[1] ?? '');
  return V1_FALLBACK[path] ?? V1_FALLBACK[first] ?? path;
}

/**
 * A v2 path with the base, for paths SvelteKit's typed resolve() does not know yet: until a
 * page exists, [...rest] catches it and links to the same page in v1.
 */
export function v2Path(path: string): string {
  return resolve(path);
}

/** v2Path for a path that may have a query: `/?compose=post` → `/v2/?compose=post`. */
export function v2Href(target: string): string {
  const at = target.indexOf('?');
  return at < 0 ? v2Path(target) : v2Path(target.slice(0, at)) + target.slice(at);
}

const BASE = resolve('/').replace(/\/$/, '');

/** `/v2/contacts/abc` → `/contacts/abc`. */
export function withoutBase(pathname: string): string {
  const rest = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  return rest === '' ? '/' : rest;
}
