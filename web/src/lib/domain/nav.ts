import type { Component } from 'svelte';
import { resolve } from '$app/paths';
import House from '@lucide/svelte/icons/house';
import Users from '@lucide/svelte/icons/users';
import Network from '@lucide/svelte/icons/network';
import Images from '@lucide/svelte/icons/images';
import UsersRound from '@lucide/svelte/icons/users-round';
import MapIcon from '@lucide/svelte/icons/map';
import Gift from '@lucide/svelte/icons/gift';

export type NavItem = {
  /** Path without the /v2 base. v2 keeps v1's paths so links survive the switch. */
  path: string;
  label: string;
  icon: Component;
  /** Shown in the phone's bottom bar; the rest live under "Mer". */
  bottom?: boolean;
};

/** Main menu, decided in docs/v2-plan.md §10 (2026-12-03). */
export const NAV: NavItem[] = [
  { path: '/', label: 'Hjem', icon: House, bottom: true },
  { path: '/contacts', label: 'Personer', icon: Users, bottom: true },
  { path: '/tree', label: 'Slektstre', icon: Network },
  { path: '/memories', label: 'Minner', icon: Images, bottom: true },
  { path: '/groups', label: 'Grupper', icon: UsersRound },
  { path: '/map', label: 'Kart', icon: MapIcon },
  { path: '/gifts', label: 'Gaver', icon: Gift }
];

export const MORE_PATH = '/more';

/** True when `path` (without base) belongs to the nav item, e.g. /contacts/abc → Personer. */
export function isCurrent(item: NavItem, path: string): boolean {
  if (item.path === '/') return path === '/';
  return path === item.path || path.startsWith(item.path + '/');
}

/** v1 has no page for these v2 paths; the "open in v1" link goes here instead. */
const V1_FALLBACK: Record<string, string> = { '/tree': '/contacts', '/more': '/' };

/** Same page in v1. Only works while v1 is at / (until the switch in phase 7). */
export function v1Href(path: string): string {
  const first = '/' + (path.split('/')[1] ?? '');
  return V1_FALLBACK[first] ?? path;
}

const BASE = resolve('/').replace(/\/$/, '');

/** `/v2/contacts/abc` → `/contacts/abc`. */
export function withoutBase(pathname: string): string {
  const rest = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  return rest === '' ? '/' : rest;
}
