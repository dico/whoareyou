// Short receipts and undo: toast('Lagret'), toast('Slettet', { action: { label: 'Angre', run } }).
// Toaster in the layout shows them. Errors stay longer and are announced at once.

export type ToastTone = 'info' | 'ok' | 'bad';

export type Toast = {
  id: number;
  message: string;
  tone: ToastTone;
  action?: { label: string; run: () => void };
  duration: number;
};

const MAX = 3;
let nextId = 1;

export const toasts = $state<{ list: Toast[] }>({ list: [] });

export function toast(
  message: string,
  options: { tone?: ToastTone; action?: Toast['action']; duration?: number } = {}
): number {
  const tone = options.tone ?? 'info';
  const duration = options.duration ?? (options.action || tone === 'bad' ? 8000 : 4000);
  const id = nextId++;
  toasts.list = [...toasts.list, { id, message, tone, action: options.action, duration }].slice(
    -MAX
  );
  return id;
}

export function dismissToast(id: number): void {
  toasts.list = toasts.list.filter((item) => item.id !== id);
}
