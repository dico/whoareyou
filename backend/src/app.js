// The Express app: middleware, routes and error handling, nothing else.
// index.js starts the server and the timed jobs; tests import this file
// directly so they get the real routes without a listening port or timers.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from './config/index.js';
import { db } from './db.js';
import { errorHandler } from './http/middleware/error.ts';
import { authenticate, authenticateMedia } from './middleware/auth.js';
import { portalAuthenticate, portalAuthenticateMedia } from './middleware/portal-auth.js';
import { tenantScope } from './middleware/tenant.js';
import { accessControl } from './middleware/access-control.js';
import authRoutes from './routes/auth.js';
import contactRoutes from './routes/contacts.js';
import postRoutes from './routes/posts.js';
import addressRoutes from './routes/addresses.js';
import relationshipRoutes from './routes/relationships.js';
import labelRoutes from './routes/labels.js';
import companyRoutes from './routes/companies.js';
import lifeEventRoutes from './routes/life-events.js';
import reminderRoutes from './routes/reminders.js';
import notificationRoutes from './http/routes/notifications.ts';
import uploadRoutes from './routes/uploads.js';
import systemRoutes from './routes/system.js';
import giftRoutes from './routes/gifts.js';
import importRoutes from './routes/import.js';
import exportRoutes from './routes/export.js';
import bookRoutes from './routes/books.js';
import portalRoutes from './routes/portal.js';
import portalAdminRoutes from './routes/portal-admin.js';
import signageRoutes from './routes/signage.js';
import circleRoutes from './routes/circles.js';
import publicWishlistRoutes from './routes/public-wishlists.js';
import apiTokenRoutes from './routes/api-tokens.js';
import { uploadsAccess } from './middleware/uploads-access.js';
import { uploadHeaders } from './utils/upload-types.js';
import { eventsRoute } from './http/routes/events.ts';
import {
  contactDirectoryRoute,
  contactProfileRoute,
  contactReportRoute,
  profileLinksRoute,
  relationshipGraphRoute
} from './http/routes/contacts.ts';
import {
  addGroupDateRoute,
  brregSearchRoute,
  brregUnitRoute,
  deleteGroupDateRoute,
  dismissedGroupDuplicatesRoute,
  groupDirectoryRoute,
  groupDuplicatesRoute,
  groupMemberHistoryRoute,
  groupMergePreviewRoute,
  groupPageRoute,
  mergeGroupsRoute,
  setGroupDuplicateAsideRoute,
  updateGroupDateRoute
} from './http/routes/groups.ts';
import {
  addReceivedRoute,
  addRecipientsRoute,
  deleteRecipientRoute,
  giftHistoryRoute,
  giftPlanningRoute,
  orderShopsRoute,
  shoppingListRoute,
  earlierRecipientsRoute,
  linkGiverRoute,
  mergeProductsRoute,
  updateRecipientRoute,
} from './http/routes/gifts.ts';
import {
  hideMemoryRoute,
  memoryDayRoute,
  mergePostDuplicatesRoute,
  photoMapRoute,
  postDuplicateGroupRoute,
  postDuplicatesRoute,
  postGroupMembersRoute,
  postViewRoute,
  timelineRoute,
  upcomingRoute
} from './http/routes/posts.ts';
import { remoteImageRoute } from './http/routes/media.ts';
import {
  addPhotoTagRoute,
  photoTagsRoute,
  profilePhotoFromTagRoute,
  removePhotoTagRoute,
  taggedPhotosRoute
} from './http/routes/photos.ts';
import { extensionInfoRoute, extensionZipRoute } from './http/routes/extension.ts';
import { EXTENSION_ZIP_NAME } from './platform/extension-package.ts';
import { addressKey, trustProxy } from './http/client-ip.ts';
import { limitKey, limitStatus, refusedHandler } from './http/rate-watch.ts';
import { startSubscribers } from './events/subscribers/index.ts';
import { v1Bridge } from './events/v1-bridge.ts';
import { activityLog } from './http/activity-log.ts';
import { accessLog } from './http/access-log.ts';
import { accessLogActorsRoute, accessLogRoute } from './http/routes/access-log.ts';

const app = express();
startSubscribers();

// req.ip is the address the external proxy saw: nginx in the container on loopback, then the
// external proxy (TRUSTED_PROXIES), and nothing further left of X-Forwarded-For
// (http/client-ip.ts, docs/security-network.md «Client IP»).
app.set('trust proxy', trustProxy(config.trustedProxies));

// Security
app.use(helmet());
// CORS — in dev `config.cors.origin` is '*' which we pass as `true` so the
// middleware echoes the request's Origin (required with credentials: true).
// In prod the config loader rejects '*' entirely; accept only the explicit
// comma-separated list of origins set via CORS_ORIGIN.
const corsOrigins = config.cors.origin === '*'
  ? true
  : config.cors.origin.split(',').map(o => o.trim()).filter(Boolean);
app.use(cors({
  origin: corsOrigins,
  credentials: true,
}));

// Body parsing
app.use(express.json());

// Who a limit refuses is written to the log and shows in GET /api/health/limits
// (http/rate-watch.ts). The strict limits count by address.
const byAddress = (req) => `ip:${addressKey(req.ip)}`;

// Rate limiting on login/register only (strict)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts, try again later' },
  validate: { xForwardedForHeader: false },
  keyGenerator: byAddress,
  handler: refusedHandler('login', byAddress),
});

// Rate limiting on all API endpoints (generous — gallery browsing can be intensive).
// Signage's public /feed and /media routes are exempt: they have their own
// dedicated limiter, and TV displays running 24/7 would otherwise eat into
// the global budget and lock the admin UI for everyone on the same IP.
// Counted per login (a whole household shares one address at home), and per address
// without one: one device in a loop stops only itself (http/rate-watch.ts).
const apiKey = limitKey(config.jwt.secret);
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // 5000, not 1000: turning 25 relationships around in Opprydding used the 1000 up (11 Dec
  // 2026). A client in a loop (150 req/s) still stops itself within about half a minute.
  max: 5000,
  message: { error: 'Too many requests, try again later' },
  validate: { xForwardedForHeader: false },
  keyGenerator: apiKey,
  handler: refusedHandler('api', apiKey),
  skip: (req) => /^\/signage\/(?:feed|media)\//.test(req.path),
});

// Stricter rate limiting for portal (guests)
const portalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { error: 'Too many requests, try again later' },
  validate: { xForwardedForHeader: false },
  keyGenerator: byAddress,
  handler: refusedHandler('portal', byAddress),
});

// Health check (no auth)
app.get('/api/health', async (req, res) => {
  try {
    await db.raw('SELECT 1');
    res.json({
      status: 'ok',
      version: '0.1.0',
      environment: config.env,
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      message: 'Database connection failed',
    });
  }
});

// Whether a rate limit refused anyone in the last two minutes (no auth, no addresses or
// logins): 503 while it does, for Pulse's monitor (http/rate-watch.ts).
app.get('/api/health/limits', (req, res) => {
  const status = limitStatus();
  res.status(status.ok ? 200 : 503).json(status);
});

// API info (no auth)
app.get('/api', (req, res) => {
  res.json({
    name: 'WhoareYou API',
    version: '0.1.0',
  });
});

// Global access control — system-wide IP and country whitelist. Runs on
// every /api and /uploads request past this point: signage tokens, portal
// logins, authenticated API, file serving. Health/info endpoints above
// are registered first and bypass this check so uptime monitoring keeps
// working. See backend/src/utils/ip.js isAccessAllowed().
app.use('/api', accessControl);
app.use('/uploads', accessControl);

// General API rate limit, /api/auth included (refresh, passkey options and the rest that
// need no login had none before, 8 Dec 2026). The info screen's feed and pictures are
// left out (above); the screen calls nothing under /api/auth.
app.use('/api', apiLimiter);

// One row per call with a login, an AI token or a portal guest: what was read, by whom
// (http/access-log.ts, docs/security.md «Access log»). Before the routers, so it sees /api/auth too.
app.use('/api', accessLog);

// The Chrome extension for download, and its version (no login: http/routes/extension.ts)
app.get('/api/extension', extensionInfoRoute);
app.get(`/api/extension/${EXTENSION_ZIP_NAME}`, extensionZipRoute);

// Auth routes — login/register have a strict rate limit as well
app.post('/api/auth/login', loginLimiter);
app.post('/api/auth/register', loginLimiter);
app.post('/api/auth/2fa/verify', loginLimiter);
app.post('/api/auth/2fa/email/verify', loginLimiter);
app.post('/api/auth/2fa/email/resend', loginLimiter);
// These check the password too (a member's two-factor is reset with PUT /members/:uuid, below)
app.post('/api/auth/2fa/disable', loginLimiter);
app.post('/api/auth/change-password', loginLimiter);
app.put('/api/auth/profile', loginLimiter);
app.post('/api/auth/passkey/login', loginLimiter);
app.post('/api/auth/forgot-password', loginLimiter);
app.post('/api/auth/reset-password', loginLimiter);
app.post('/api/auth/invite', loginLimiter);
app.put('/api/auth/members/:uuid', loginLimiter);
app.post('/api/auth/members/:uuid/invitation', loginLimiter);
app.post('/api/auth/invitation', loginLimiter);
app.post('/api/auth/invitation/accept', loginLimiter);
app.post('/api/portal/auth/login', loginLimiter);
app.post('/api/portal/auth/link', loginLimiter);
app.use('/api/auth', authRoutes);

// Successful writes through v1 routes → 'v1.changed' events (until v1 is gone)
app.use('/api', v1Bridge);
// What signed-in people write, and what they are refused (Systemadministrasjon → Logg).
app.use('/api', activityLog);

// Server-Sent Events for v2: tells open screens what changed
app.get('/api/events', authenticate, tenantScope, eventsRoute);

// v2 routes that sit inside a v1 area go before that area's router
app.get('/api/contacts/directory', authenticate, tenantScope, contactDirectoryRoute);
app.get('/api/contacts/:uuid/profile', authenticate, tenantScope, contactProfileRoute);
app.post('/api/contacts/by-links', authenticate, tenantScope, profileLinksRoute);
app.get('/api/relationships/graph', authenticate, tenantScope, relationshipGraphRoute);
app.post('/api/reports/contacts', authenticate, tenantScope, contactReportRoute);
app.get('/api/companies/directory', authenticate, tenantScope, groupDirectoryRoute);
app.get('/api/companies/brreg/search', authenticate, tenantScope, brregSearchRoute);
app.get('/api/companies/brreg/units/:orgNumber', authenticate, tenantScope, brregUnitRoute);
app.get('/api/companies/tools/duplicates', authenticate, tenantScope, groupDuplicatesRoute);
app.get('/api/companies/tools/dismissed-duplicates', authenticate, tenantScope, dismissedGroupDuplicatesRoute);
app.post('/api/companies/tools/dismiss-duplicate', authenticate, tenantScope, setGroupDuplicateAsideRoute(false));
app.post('/api/companies/tools/restore-duplicate', authenticate, tenantScope, setGroupDuplicateAsideRoute(true));
app.get('/api/companies/tools/merge-preview', authenticate, tenantScope, groupMergePreviewRoute);
app.post('/api/companies/tools/merge', authenticate, tenantScope, mergeGroupsRoute);
app.get('/api/companies/:uuid/page', authenticate, tenantScope, groupPageRoute);
app.get('/api/companies/:uuid/member-history', authenticate, tenantScope, groupMemberHistoryRoute);
app.post('/api/companies/:uuid/dates', authenticate, tenantScope, addGroupDateRoute);
app.put('/api/companies/dates/:dateId', authenticate, tenantScope, updateGroupDateRoute);
app.delete('/api/companies/dates/:dateId', authenticate, tenantScope, deleteGroupDateRoute);
app.get('/api/gifts/planning', authenticate, tenantScope, giftPlanningRoute);
app.get('/api/gifts/shopping', authenticate, tenantScope, shoppingListRoute);
app.put('/api/gifts/products/:uuid/shops', authenticate, tenantScope, orderShopsRoute);
app.get('/api/gifts/planning/earlier', authenticate, tenantScope, earlierRecipientsRoute);
app.get('/api/gifts/history/:contactUuid', authenticate, tenantScope, giftHistoryRoute);
app.post('/api/gifts/events/:uuid/recipients', authenticate, tenantScope, addRecipientsRoute);
app.put('/api/gifts/recipients/:uuid', authenticate, tenantScope, updateRecipientRoute);
app.delete('/api/gifts/recipients/:uuid', authenticate, tenantScope, deleteRecipientRoute);
app.post('/api/gifts/events/:uuid/received', authenticate, tenantScope, addReceivedRoute);
app.put('/api/gifts/events/:uuid/givers', authenticate, tenantScope, linkGiverRoute);
app.post('/api/gifts/products/:uuid/merge', authenticate, tenantScope, mergeProductsRoute);
app.get('/api/media/remote-image', authenticate, tenantScope, remoteImageRoute);
app.get('/api/photo-tags', authenticate, tenantScope, photoTagsRoute);
app.post('/api/photo-tags', authenticate, tenantScope, addPhotoTagRoute);
app.delete('/api/photo-tags/:uuid', authenticate, tenantScope, removePhotoTagRoute);
app.post('/api/photo-tags/:uuid/profile-photo', authenticate, tenantScope, profilePhotoFromTagRoute);
app.get('/api/contacts/:uuid/tagged-photos', authenticate, tenantScope, taggedPhotosRoute);
app.get('/api/posts/timeline', authenticate, tenantScope, timelineRoute);
app.get('/api/posts/memories/day', authenticate, tenantScope, memoryDayRoute);
app.get('/api/posts/map', authenticate, tenantScope, photoMapRoute);
app.get('/api/posts/duplicates', authenticate, tenantScope, postDuplicatesRoute);
app.post('/api/posts/duplicates/merge', authenticate, tenantScope, mergePostDuplicatesRoute);
app.get('/api/posts/duplicates/:uuid', authenticate, tenantScope, postDuplicateGroupRoute);
app.get('/api/posts/:uuid/view', authenticate, tenantScope, postViewRoute);
app.get('/api/posts/:uuid/groups/:groupUuid/members', authenticate, tenantScope, postGroupMembersRoute);
app.post('/api/posts/:uuid/hide-memory', authenticate, tenantScope, hideMemoryRoute);
app.delete('/api/posts/:uuid/hide-memory', authenticate, tenantScope, hideMemoryRoute);
app.get('/api/calendar/upcoming', authenticate, tenantScope, upcomingRoute);
// The access log as rows for a CSV: every household for a system admin, one's own for its admin
app.get('/api/system/access-log/actors', authenticate, tenantScope, accessLogActorsRoute('system'));
app.get('/api/system/access-log', authenticate, tenantScope, accessLogRoute('system'));
app.get('/api/auth/tenant/access-log/actors', authenticate, tenantScope, accessLogActorsRoute('household'));
app.get('/api/auth/tenant/access-log', authenticate, tenantScope, accessLogRoute('household'));

// Protected routes (require auth + tenant scope)
app.use('/api/contacts', authenticate, tenantScope, contactRoutes);
app.use('/api/posts', authenticate, tenantScope, postRoutes);
app.use('/api/addresses', authenticate, tenantScope, addressRoutes);
app.use('/api/relationships', authenticate, tenantScope, relationshipRoutes);
app.use('/api/labels', authenticate, tenantScope, labelRoutes);
app.use('/api/companies', authenticate, tenantScope, companyRoutes);
app.use('/api/life-events', authenticate, tenantScope, lifeEventRoutes);
app.use('/api/reminders', authenticate, tenantScope, reminderRoutes);
app.use('/api/notifications', authenticate, tenantScope, notificationRoutes);
app.use('/api/gifts', authenticate, tenantScope, giftRoutes);
app.use('/api/circles', authenticate, tenantScope, circleRoutes);
app.use('/api/api-tokens', authenticate, tenantScope, apiTokenRoutes);
// System routes — registration-status is public (must be before catch-all)
app.use('/api/system', (req, res, next) => {
  if (req.path === '/registration-status' && req.method === 'GET') return next();
  authenticate(req, res, next);
}, systemRoutes);
app.use('/api/portal', portalLimiter, portalRoutes); // Portal has own auth + stricter rate limit
app.use('/api/portal-admin', authenticate, tenantScope, portalAdminRoutes);
// Signage rate limiters — public token-based endpoints, no auth. /feed is
// polled infrequently; /media serves one request per image (pool of ~30
// images per screen, plus rotation), so it needs a much higher budget.
const signageFeedLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, keyGenerator: byAddress });
const signageMediaLimiter = rateLimit({ windowMs: 60 * 1000, max: 600, keyGenerator: byAddress });
const signageFeedPath = /^\/feed\/[^/]+$/;
const signageMediaPath = /^\/media\/[^/]+$/;
app.use('/api/signage', (req, res, next) => {
  if (signageFeedPath.test(req.path)) return signageFeedLimiter(req, res, next);
  if (signageMediaPath.test(req.path)) return signageMediaLimiter(req, res, next);
  authenticate(req, res, (err) => {
    if (err) return next(err);
    tenantScope(req, res, next);
  });
}, signageRoutes);
// Public wishlist share links — token-based, no auth. Image requests are one
// per item, so the budget allows a full list plus a few reloads per minute.
const publicWishlistLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: byAddress });
app.use('/api/public/wishlists', publicWishlistLimiter, publicWishlistRoutes);
app.use('/api/import', authenticate, tenantScope, importRoutes);
const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 10,
  keyGenerator: (req) => `export-${addressKey(req.ip)}`,
  skip: (req) => !req.path.startsWith('/data') && !req.path.startsWith('/full') && !req.path.startsWith('/download'),
});
app.use('/api/export', exportLimiter, authenticate, tenantScope, exportRoutes);
app.use('/api/books', authenticate, tenantScope, bookRoutes);
app.use('/api', authenticate, tenantScope, uploadRoutes);

// Protected file serving — auth check + tenant validation. In the app the media cookie
// (way_media, http/refresh-cookie.ts), which <img> and <video> send by themselves; scripts and
// API tokens send the Authorization header. Never a token in the address (?token= is ignored:
// it ended up in proxy logs, cache keys and the history).
app.use('/uploads/', (req, res, next) => {
  // Try main auth first, fall back to portal auth: the portal's media cookie
  // (way_portal_media), or a portal token in the Authorization header.
  const main = req.headers.authorization ? authenticate : authenticateMedia;
  main(req, res, (err) => {
    if (err || !req.user) {
      const portal = req.headers.authorization ? portalAuthenticate : portalAuthenticateMedia;
      portal(req, res, (portalErr) => {
        if (portalErr || !req.portal) return res.status(401).json({ error: 'Authentication required' });
        req.tenantId = req.portal.tenantId;
        next();
      });
    } else {
      tenantScope(req, res, next);
    }
  });
},
// The file must belong to something in the caller's household that they may see
// (middleware/uploads-access.js); unknown folders are refused.
uploadsAccess,
// Pictures and videos are shown; anything else is a download, never a page on this
// origin (utils/upload-types.js).
express.static(config.uploads.dir, {
  maxAge: '1d',
  setHeaders: (res, filePath) => {
    res.set('Cache-Control', 'private, max-age=86400');
    res.set(uploadHeaders(filePath));
  },
}));

// Error handler (must be last)
app.use(errorHandler);

export default app;
