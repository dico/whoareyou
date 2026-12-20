import type { Component } from 'svelte';
import ImageIcon from '@lucide/svelte/icons/image';
import MessagesSquare from '@lucide/svelte/icons/messages-square';
import type { MessageKey } from '#lib/i18n/i18n.svelte.ts';

export type PortalNavItem = { path: string; label: MessageKey; icon: Component };

/**
 * The family portal's menu (docs/portal.md, «The guest's pages»). A new page for guests
 * (wishlists, the family tree) is one more item here and one more route under routes/portal.
 */
export const PORTAL_NAV: PortalNavItem[] = [
  { path: '/portal', label: 'portal.feed.posts', icon: MessagesSquare },
  { path: '/portal/photos', label: 'portal.feed.photos', icon: ImageIcon }
];

/** The guest's own page: name, e-mail choices and «Logg ut». */
export const PORTAL_ME_PATH = '/portal/me';

/** Portal pages without the menu: nobody is signed in on them yet. */
export const PORTAL_BARE_PATHS: readonly string[] = ['/portal/login', '/portal/s'];
