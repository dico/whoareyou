// Push notifications on this device: the browser's subscription, saved on the server so
// domain/notifications can send to it. The service worker is static/sw.js (push only, no
// caching), registered at the root at the same address as v1's, so older subscriptions stay.
import { VapidKey } from '#contracts';
import { apiGet, apiSend } from './client.ts';

export type PushState = 'unsupported' | 'denied' | 'on' | 'off';

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  return existing ?? navigator.serviceWorker.register('/sw.js');
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Whether this device gets push, may get it, or cannot. */
export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return (await currentSubscription()) ? 'on' : 'off';
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Asks for permission, subscribes and saves the subscription. Returns the new state. */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const { publicKey } = await apiGet('/notifications/push/vapid-key', VapidKey);
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const subscription = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey)
  });
  const json = subscription.toJSON();
  await apiSend('POST', '/notifications/push/subscribe', {
    endpoint: json.endpoint,
    keys: json.keys
  });
  return 'on';
}

/** Stops push on this device, here and on the server. */
export async function disablePush(): Promise<PushState> {
  const subscription = await currentSubscription();
  if (subscription) {
    try {
      await apiSend('POST', '/notifications/push/unsubscribe', {
        endpoint: subscription.endpoint
      });
    } finally {
      await subscription.unsubscribe();
    }
  }
  return pushState();
}

/** Sends a test notification to the user's devices. */
export function testPush(): Promise<void> {
  return apiSend('POST', '/notifications/push/test', {});
}
