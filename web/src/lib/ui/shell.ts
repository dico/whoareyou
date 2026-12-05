import type { Component } from 'svelte';

/** One link in AppShell's menus. `href` is already resolved (includes the base path). */
export type ShellLink = {
  href: string;
  label: string;
  icon: Component;
  current: boolean;
};
