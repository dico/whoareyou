// Ask before something that cannot be undone (docs/conventions.md: never window.confirm).
//   if (await confirmDialog({ title: 'Slette Ola?', confirmLabel: 'Slett', danger: true })) …
// ConfirmDialog in the layout shows the question. It may open over a Sheet.

export type ConfirmOptions = {
  title: string;
  text?: string;
  /** Defaults to "OK"-like wording from the caller; always say what happens ("Slett"). */
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button, and Cancel gets the focus. */
  danger?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

export const confirmState = $state<{ current: Pending | null }>({ current: null });

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  confirmState.current?.resolve(false);
  return new Promise((resolve) => {
    confirmState.current = { ...options, resolve };
  });
}

/** Called by ConfirmDialog when the user answers or dismisses. */
export function answerConfirm(ok: boolean): void {
  const pending = confirmState.current;
  confirmState.current = null;
  pending?.resolve(ok);
}
