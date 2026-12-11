// This tab's id, sent with every API call (X-Way-Tab). The server passes it on in the
// realtime message for the change, so the tab that made it knows the message is its own
// echo (refetch-batch.ts). Random per tab; it says nothing about the user.
export const TAB_ID: string =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
