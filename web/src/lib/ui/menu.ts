// The ⋯ menu's items (Menu.svelte), and the trigger of a Popover. In a .ts module so pages
// and their checks see the types.
import type { Component } from 'svelte';

export type MenuAction = {
  label: string;
  /** A second line under the label, in small type. */
  hint?: string;
  icon?: Component;
  onselect?: () => void;
  href?: string;
  danger?: boolean;
  /** Keyboard hint shown at the end, e.g. "Del". */
  kbd?: string;
  disabled?: boolean;
  /** A setting that is on or off (a filter): shown with a check box. */
  checked?: boolean;
  /** One choice of several (which occasion, which type): the chosen one gets a check mark. */
  selected?: boolean;
};
export type MenuItem = MenuAction | { separator: true } | { heading: string };

export type TriggerProps = {
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string;
  onclick: (event: MouseEvent) => void;
};

/** What Popover.svelte hands its trigger: a button that opens a box, not a menu. */
export type PopoverTrigger = {
  'aria-haspopup': 'dialog';
  'aria-expanded': boolean;
  'aria-controls': string;
  onclick: (event: MouseEvent) => void;
};
