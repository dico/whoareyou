// Every subscriber, started once when the app is created (app.js).
// Push and e-mail digests are still started by the notifications subscriber
// (utils/notification-prefs.js and services/); audit moves here later.
import { subscribeNotifications } from './notifications.ts';
import { subscribeRealtime } from './realtime.ts';
import { subscribeSecurityAlerts } from './security-alerts.ts';

let started = false;

export function startSubscribers(): void {
  if (started) return;
  started = true;
  subscribeRealtime();
  subscribeNotifications();
  subscribeSecurityAlerts();
}
