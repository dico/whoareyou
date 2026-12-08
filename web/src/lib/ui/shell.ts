import type { Component } from 'svelte';

/** One link in AppShell's menus. `href` is already resolved (includes the base path). */
export type ShellLink = {
  href: string;
  label: string;
  icon: Component;
  current: boolean;
  /** A quiet number after the label (unread notifications, people). */
  count?: number;
  /** The count is unread: a filled red Badge, not grey text. */
  badge?: boolean;
};

/** One choice in the «Legg til» sheet. */
export type ShellAction = {
  href: string;
  label: string;
  icon: Component;
  /** Outside v2 (a v1 page): a full page load. */
  external?: boolean;
};

export type ShellUser = { name: string; src?: string | null; href: string };
