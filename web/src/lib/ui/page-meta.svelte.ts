// What the current page tells the frame: its title and where "back" goes. PageHeader writes it,
// AppShell shows it in the phone's top bar (and the layout in the browser tab).

export type BackLink = { href: string; label: string };

export const pageMeta = $state<{ title: string | null; back: BackLink | null }>({
  title: null,
  back: null
});
