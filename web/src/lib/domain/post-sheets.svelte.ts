// The sheets for a post that is already shared: «Endre» (the composer in edit mode) and
// «Flytt til en person / gruppe». A card asks for them here, and PostSheets in the layout
// shows them, so they work the same from a card in a sheet (Minner, the map): there is only
// ever one sheet open, and a sheet inside one that closes would not show.
import type { TimelinePost } from '#contracts';

export type MoveTo = 'person' | 'group';

export const postSheets = $state<{
  edit: TimelinePost | null;
  editing: boolean;
  move: { post: TimelinePost; to: MoveTo } | null;
  moving: boolean;
}>({ edit: null, editing: false, move: null, moving: false });

/** Opens the composer with the post in it. */
export function editPost(post: TimelinePost): void {
  postSheets.edit = post;
  postSheets.editing = true;
}

/** Opens «Flytt til en person» or «Flytt til en gruppe». */
export function movePost(post: TimelinePost, to: MoveTo): void {
  postSheets.move = { post, to };
  postSheets.moving = true;
}
