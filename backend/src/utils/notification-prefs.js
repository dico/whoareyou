// Moved to domain/notifications (docs/conventions.md, One place per thing): the rules are in
// rules.ts and the one way to make a notification is service.ts. This file
// stays so v1's routes and services keep their imports; it goes with v1.
export { NOTIFICATION_TYPES, isValidScope as isValidScopeForType } from '../domain/notifications/rules.ts';
export { shouldNotify, tryCreateNotification } from '../domain/notifications/service.ts';
