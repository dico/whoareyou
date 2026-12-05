// Groups (v1's companies) in the app: the icon for each kind of group.
import type { Component } from 'svelte';
import Building2 from '@lucide/svelte/icons/building-2';
import GraduationCap from '@lucide/svelte/icons/graduation-cap';
import Trophy from '@lucide/svelte/icons/trophy';
import UsersRound from '@lucide/svelte/icons/users-round';

const ICONS: Record<string, Component> = {
  company: Building2,
  school: GraduationCap,
  class: GraduationCap,
  team: Trophy
};

/** The icon for a group type (company, school, class, team …), people for the rest. */
export function groupIcon(type: string): Component {
  return ICONS[type] ?? UsersRound;
}
