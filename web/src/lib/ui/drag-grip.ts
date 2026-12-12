// A grip to drag a row up or down a list: with a mouse, a finger or a pen (pointer events, so
// it works on a phone, where HTML drag and drop does not), or ↑/↓ when the grip has focus.
// The list moves while dragging (`onmove` with the row's key and the key it now stands at);
// `ondrop` comes once, when the finger is lifted or after a key, to save the new order.
//
//   <button data-key={s.key} use:dragGrip={{ key: s.key, rows: () => listEl.querySelectorAll('[data-key]'),
//     onmove: (key, to) => (order = moveKey(order, key, to)), ondrop: save }}>
//
// `rows` are the grips (or the rows) with `data-key`, one per row, in order; the row being
// dragged (the grip's <li>) gets the class `dragging`. The grip needs `touch-action: none`, so
// the page does not scroll.

export type DragGripOptions = {
  key: string;
  /** One element per row (its grip, or the row), in the order they stand now, with `data-key`. */
  rows: () => Iterable<HTMLElement>;
  /** Move `key` to where `to` stands. */
  onmove: (key: string, to: string) => void;
  ondrop: () => void;
};

export function dragGrip(node: HTMLElement, initial: DragGripOptions) {
  let opts = initial;
  let dragging = false;

  const list = () => [...opts.rows()];

  /** The key whose place the pointer is over, if the row should move there. */
  function targetAt(y: number): string | null {
    const rows = list();
    const at = rows.findIndex((r) => r.dataset.key === opts.key);
    if (at < 0) return null;
    let to = rows.findIndex((r) => {
      const box = r.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    if (to < 0) to = rows.length - 1;
    else if (to > at) to -= 1;
    return to === at ? null : (rows[to]?.dataset.key ?? null);
  }

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = true;
    node.setPointerCapture(e.pointerId);
    node.closest('li')?.classList.add('dragging');
  }

  function move(e: PointerEvent) {
    if (!dragging) return;
    const to = targetAt(e.clientY);
    if (to) opts.onmove(opts.key, to);
  }

  function up(e: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    if (node.hasPointerCapture(e.pointerId)) node.releasePointerCapture(e.pointerId);
    for (const r of list()) r.closest('li')?.classList.remove('dragging');
    opts.ondrop();
  }

  function key(e: KeyboardEvent) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const keys = list().map((r) => r.dataset.key ?? '');
    const to = keys[keys.indexOf(opts.key) + (e.key === 'ArrowUp' ? -1 : 1)];
    if (!to) return;
    opts.onmove(opts.key, to);
    opts.ondrop();
    // The row is drawn again in its new place: keep the focus on its grip.
    requestAnimationFrame(() => node.focus());
  }

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', up);
  node.addEventListener('keydown', key);

  return {
    update(next: DragGripOptions) {
      opts = next;
    },
    destroy() {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', up);
      node.removeEventListener('keydown', key);
    }
  };
}
