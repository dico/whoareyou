// The app's service worker: Web Push and what a tap on a notification opens. Nothing is
// cached (nginx serves the app, and a cache would have to be versioned and purged on every
// deploy). Registered at the root by lib/api/push.ts, at the same address v1's had, so the
// push subscriptions made before the switch keep working.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// The payload from backend/src/services/notification-push.js: { title, body, icon, tag, url }.
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'WhoareYou', body: event.data.text() };
  }
  const title = payload.title || 'WhoareYou';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/img/icon-192.png',
    badge: payload.badge || '/img/icon-192.png',
    tag: payload.tag,
    data: { url: payload.url || '/' },
    renotify: !!payload.tag
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

/** The page to open: a path in this app. Anything on another site opens the home page. */
function target(url) {
  try {
    const to = new URL(url || '/', self.location.origin);
    return to.origin === self.location.origin ? to.href : self.location.origin + '/';
  } catch {
    return self.location.origin + '/';
  }
}

// A tap opens the page the notification is about: in the app's window when one is open
// (it is focused and goes there), otherwise in a new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = target(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const same = windows.find((client) => client.url === url);
      if (same) return same.focus();
      const open = windows.find((client) => client.url.startsWith(self.location.origin + '/'));
      if (open) {
        try {
          await open.focus();
          return await open.navigate(url);
        } catch {
          // Not controlled by this worker yet (navigate refuses): open a window instead.
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
