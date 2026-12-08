import type { Component } from 'svelte';

/** Something picked in a multi-select Combobox, shown as a chip inside the field. */
export type ComboChip = {
  key: string;
  label: string;
  avatar?: { name: string; src?: string | null };
  icon?: Component;
};
