import type { Component } from 'svelte';
import Gift from '@lucide/svelte/icons/gift';
import ImageIcon from '@lucide/svelte/icons/image';
import MessagesSquare from '@lucide/svelte/icons/messages-square';
import Network from '@lucide/svelte/icons/network';
import type { PortalRights } from '#contracts';
import type { MessageKey } from '#lib/i18n/i18n.svelte.ts';

export type PortalNavItem = {
  path: string;
  label: MessageKey;
  icon: Component;
  /** Shown only when the guest may use the page (the API refuses it otherwise). */
  shown?: (rights: PortalRights) => boolean;
};

/**
 * The family portal's menu (docs/portal.md, «Pages»). A new page for guests is one more item
 * here and one more route under routes/portal; a page a right opens says which.
 */
export const PORTAL_NAV: PortalNavItem[] = [
  { path: '/portal', label: 'portal.feed.posts', icon: MessagesSquare },
  { path: '/portal/photos', label: 'portal.feed.photos', icon: ImageIcon },
  {
    path: '/portal/wishlists',
    label: 'portal.wishes.title',
    icon: Gift,
    shown: (r) => r.see_wishlists || r.edit_own_wishes
  },
  { path: '/portal/tree', label: 'portal.tree.title', icon: Network, shown: (r) => r.see_tree }
];

/** The menu for a guest with these rights; only what is always there while they load. */
export function portalNav(rights: PortalRights | undefined): PortalNavItem[] {
  return PORTAL_NAV.filter((item) => !item.shown || (rights !== undefined && item.shown(rights)));
}

/** The guest's own page: name, e-mail choices and «Logg ut». */
export const PORTAL_ME_PATH = '/portal/me';

/** Portal pages without the menu: nobody is signed in on them yet. */
export const PORTAL_BARE_PATHS: readonly string[] = ['/portal/login', '/portal/s'];
