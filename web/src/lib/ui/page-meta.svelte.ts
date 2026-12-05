// What the current page tells the frame: its title and where "back" goes. PageHeader writes it,
// AppShell shows it in the phone's top bar (and the layout in the browser tab). A work surface
// such as the tree sets `bleed` to fill the space beside the menu, without the page's margins.

export type BackLink = { href: string; label: string };

export const pageMeta = $state<{ title: string | null; back: BackLink | null; bleed: boolean }>({
  title: null,
  back: null,
  bleed: false
});
