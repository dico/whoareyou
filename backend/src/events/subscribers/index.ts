// Every subscriber, started once when the app is created (app.js).
// notifications, push, email and audit move here from the routes in phase 4.
import { subscribeRealtime } from './realtime.ts';

let started = false;

export function startSubscribers(): void {
  if (started) return;
  started = true;
  subscribeRealtime();
}
