// /api/notifications: the list, read marks, each user's rules and overrides,
// and push devices. Thin: read the request, call domain/notifications, answer.
// Used by v1 and v2 alike; mounted in app.js under authenticate + tenantScope.
// API tokens never get here (utils/api-token-policy.js).
import { Router, type Request } from 'express';
import {
  MarkNotificationsRead,
  NotificationOverrideInput,
  NotificationPrefPatch,
  PushSubscriptionInput,
  PushUnsubscribeInput
} from '../../contracts.ts';
import { feed, listNotifications, listOverrides, listPrefs, prefMeta } from '../../domain/notifications/queries.ts';
import {
  markRead,
  removeOverride,
  setOverride,
  setPref,
  subscribePush,
  unsubscribePush
} from '../../domain/notifications/service.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { generateNotificationsForTenant } from '../../services/notification-generate.js';
import { getVapidKeys, sendPushToUser } from '../../services/notification-push.js';
import { parse } from '../parse.ts';

const router = Router();

/** ?limit= as a whole number between 1 and max. */
function limitOf(req: Request, fallback: number, max: number): number {
  const n = Number.parseInt(String(req.query.limit ?? ''), 10);
  return Math.min(Number.isFinite(n) && n > 0 ? n : fallback, max);
}

// GET /api/notifications?unread_only&limit (v1's bell)
router.get('/', async (req, res, next) => {
  try {
    res.json(
      await listNotifications(ctxFromRequest(req), {
        unreadOnly: req.query.unread_only === 'true',
        limit: limitOf(req, 20, 100)
      })
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/feed?limit (v2's list and bell)
router.get('/feed', async (req, res, next) => {
  try {
    res.json(await feed(ctxFromRequest(req), limitOf(req, 50, 100)));
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/mark-read { ids? }: these, or all unread
router.post('/mark-read', async (req, res, next) => {
  try {
    const { ids } = parse(MarkNotificationsRead, req.body);
    await markRead(ctxFromRequest(req), ids);
    res.json({ message: 'Marked as read' });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/generate: today's date notifications for the family (also a timed job)
router.post('/generate', async (req, res, next) => {
  try {
    const generated = await generateNotificationsForTenant(ctxFromRequest(req).tenantId);
    res.json({ message: `Generated ${generated} notifications` });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/prefs
router.get('/prefs', async (req, res, next) => {
  try {
    res.json({ prefs: await listPrefs(ctxFromRequest(req)), meta: prefMeta() });
  } catch (err) {
    next(err);
  }
});

// PUT /api/notifications/prefs/:type
router.put('/prefs/:type', async (req, res, next) => {
  try {
    const ctx = ctxFromRequest(req);
    await setPref(ctx, req.params.type, parse(NotificationPrefPatch, req.body));
    const pref = (await listPrefs(ctx)).find((p) => p.type === req.params.type);
    res.json({ pref });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/overrides
router.get('/overrides', async (req, res, next) => {
  try {
    res.json({ overrides: await listOverrides(ctxFromRequest(req)) });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/overrides { contact_uuid, type, mode }
router.post('/overrides', async (req, res, next) => {
  try {
    const { id, created } = await setOverride(ctxFromRequest(req), parse(NotificationOverrideInput, req.body));
    res.status(created ? 201 : 200).json({ id });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/notifications/overrides/:id
router.delete('/overrides/:id', async (req, res, next) => {
  try {
    await removeOverride(ctxFromRequest(req), Number(req.params.id));
    res.json({ message: 'Override removed' });
  } catch (err) {
    next(err);
  }
});

// ── Web Push ──

// GET /api/notifications/push/vapid-key: the public key browsers subscribe with
router.get('/push/vapid-key', async (req, res, next) => {
  try {
    const { publicKey } = await getVapidKeys();
    res.json({ publicKey });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/push/subscribe { endpoint, keys: { p256dh, auth } }
router.post('/push/subscribe', async (req, res, next) => {
  try {
    const input = parse(PushSubscriptionInput, req.body);
    const { id, created } = await subscribePush(ctxFromRequest(req), input, req.headers['user-agent'] ?? '');
    res.status(created ? 201 : 200).json({ id });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/push/unsubscribe { endpoint }
router.post('/push/unsubscribe', async (req, res, next) => {
  try {
    const { endpoint } = parse(PushUnsubscribeInput, req.body);
    await unsubscribePush(ctxFromRequest(req), endpoint);
    res.json({ message: 'Unsubscribed' });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/push/test: a test push to the signed-in user's devices
router.post('/push/test', async (req, res, next) => {
  try {
    const ctx = ctxFromRequest(req);
    const sent = await sendPushToUser(ctx.userId, ctx.tenantId, {
      title: '🔔 WhoareYou',
      body: 'Testvarsel — push fungerer!',
      icon: '/img/icon-192.png',
      url: '/settings/notifications',
      tag: 'test-push'
    });
    res.json({ sent });
  } catch (err) {
    next(err);
  }
});

export default router;
