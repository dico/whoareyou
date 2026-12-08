// Hurtigvisning: a person in a panel over the page (PersonPeek, mounted once in the app
// layout), so a name can be looked at without leaving the page. `peek(uuid)` opens it; a name
// inside it opens the next one on top, with a way back. `peekLink` makes an ordinary link to a
// person page peek instead, while ⌘/Ctrl-click, middle click and «open in new tab» still open
// the page.

export const peekState = $state<{ stack: string[] }>({ stack: [] });

/** Opens the peek at this person (a fresh one: what was open before is forgotten). */
export function peek(uuid: string): void {
  peekState.stack = [uuid];
}

/** From inside the peek: this person on top, with a way back. */
export function peekInto(uuid: string): void {
  if (peekState.stack.at(-1) !== uuid) peekState.stack = [...peekState.stack, uuid];
}

export function peekBack(): void {
  peekState.stack = peekState.stack.slice(0, -1);
}

export function closePeek(): void {
  peekState.stack = [];
}

/** Whether the peek was opened at this person: the row in the list it came from is marked. */
export function peeking(uuid: string): boolean {
  return peekState.stack[0] === uuid;
}

/** A plain click: not with a modifier key, and not the middle button. */
export function plainClick(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/** For an onclick on a link to the person's page: a plain click peeks instead. */
export function peekLink(uuid: string, open: (uuid: string) => void = peek) {
  return (event: MouseEvent) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    open(uuid);
  };
}
