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
import { authenticate } from './middleware/auth.js';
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
import { filterVisiblePosts } from './utils/visibility.js';
import { eventsRoute } from './http/routes/events.ts';
import {
  contactDirectoryRoute,
  contactProfileRoute,
  contactReportRoute,
  relationshipGraphRoute
} from './http/routes/contacts.ts';
import {
  addGroupDateRoute,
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
  linkGiverRoute,
  mergeProductsRoute,
  updateRecipientRoute,
} from './http/routes/gifts.ts';
import {
  hideMemoryRoute,
  memoryDayRoute,
  mergePostDuplicatesRoute,
  photoMapRoute,
  postDuplicatesRoute,
  postGroupMembersRoute,
  postViewRoute,
  timelineRoute,
  upcomingRoute
} from './http/routes/posts.ts';
import { remoteImageRoute } from './http/routes/media.ts';
import { startSubscribers } from './events/subscribers/index.ts';
import { v1Bridge } from './events/v1-bridge.ts';

const app = express();
startSubscribers();

// Trust any proxy on a loopback / link-local / private network. The real
// chain is: external reverse proxy → in-container nginx → node, so a fixed
// hop count (e.g. 1) lands on the external proxy IP for every session.
// Trusting all private-range proxies makes Express peel the whole internal
// chain off X-Forwarded-For and surface the actual client IP via req.ip.
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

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

// Rate limiting on login/register only (strict)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts, try again later' },
  validate: { xForwardedForHeader: false },
});

// Rate limiting on all API endpoints (generous — gallery browsing can be intensive).
// Signage's public /feed and /media routes are exempt: they have their own
// dedicated limiter, and TV displays running 24/7 would otherwise eat into
// the global budget and lock the admin UI for everyone on the same IP.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: { error: 'Too many requests, try again later' },
  validate: { xForwardedForHeader: false },
  skip: (req) => /^\/signage\/(?:feed|media)\//.test(req.path),
});

// Stricter rate limiting for portal (guests)
const portalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { error: 'Too many requests, try again later' },
  validate: { xForwardedForHeader: false },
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

// Auth routes — login/register have strict rate limit, rest uses general API limit
app.post('/api/auth/login', loginLimiter);
app.post('/api/auth/register', loginLimiter);
app.post('/api/auth/2fa/verify', loginLimiter);
app.post('/api/auth/2fa/email/verify', loginLimiter);
app.post('/api/auth/2fa/email/resend', loginLimiter);
// These check the password too (a member's two-factor is reset with PUT /members/:uuid, below)
app.post('/api/auth/2fa/disable', loginLimiter);
app.post('/api/auth/change-password', loginLimiter);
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

// General API rate limit
app.use('/api', apiLimiter);

// Successful writes through v1 routes → 'v1.changed' events (until v1 is gone)
app.use('/api', v1Bridge);

// Server-Sent Events for v2: tells open screens what changed
app.get('/api/events', authenticate, tenantScope, eventsRoute);

// v2 routes that sit inside a v1 area go before that area's router
app.get('/api/contacts/directory', authenticate, tenantScope, contactDirectoryRoute);
app.get('/api/contacts/:uuid/profile', authenticate, tenantScope, contactProfileRoute);
app.get('/api/relationships/graph', authenticate, tenantScope, relationshipGraphRoute);
app.post('/api/reports/contacts', authenticate, tenantScope, contactReportRoute);
app.get('/api/companies/directory', authenticate, tenantScope, groupDirectoryRoute);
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
app.get('/api/gifts/history/:contactUuid', authenticate, tenantScope, giftHistoryRoute);
app.post('/api/gifts/events/:uuid/recipients', authenticate, tenantScope, addRecipientsRoute);
app.put('/api/gifts/recipients/:uuid', authenticate, tenantScope, updateRecipientRoute);
app.delete('/api/gifts/recipients/:uuid', authenticate, tenantScope, deleteRecipientRoute);
app.post('/api/gifts/events/:uuid/received', authenticate, tenantScope, addReceivedRoute);
app.put('/api/gifts/events/:uuid/givers', authenticate, tenantScope, linkGiverRoute);
app.post('/api/gifts/products/:uuid/merge', authenticate, tenantScope, mergeProductsRoute);
app.get('/api/media/remote-image', authenticate, tenantScope, remoteImageRoute);
app.get('/api/posts/timeline', authenticate, tenantScope, timelineRoute);
app.get('/api/posts/memories/day', authenticate, tenantScope, memoryDayRoute);
app.get('/api/posts/map', authenticate, tenantScope, photoMapRoute);
app.get('/api/posts/duplicates', authenticate, tenantScope, postDuplicatesRoute);
app.post('/api/posts/duplicates/merge', authenticate, tenantScope, mergePostDuplicatesRoute);
app.get('/api/posts/:uuid/view', authenticate, tenantScope, postViewRoute);
app.get('/api/posts/:uuid/groups/:groupUuid/members', authenticate, tenantScope, postGroupMembersRoute);
app.post('/api/posts/:uuid/hide-memory', authenticate, tenantScope, hideMemoryRoute);
app.delete('/api/posts/:uuid/hide-memory', authenticate, tenantScope, hideMemoryRoute);
app.get('/api/calendar/upcoming', authenticate, tenantScope, upcomingRoute);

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
const signageFeedLimiter = rateLimit({ windowMs: 60 * 1000, max: 60 });
const signageMediaLimiter = rateLimit({ windowMs: 60 * 1000, max: 600 });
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
const publicWishlistLimiter = rateLimit({ windowMs: 60 * 1000, max: 120 });
app.use('/api/public/wishlists', publicWishlistLimiter, publicWishlistRoutes);
app.use('/api/import', authenticate, tenantScope, importRoutes);
const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 10,
  keyGenerator: (req) => `export-${req.user?.id || req.ip}`,
  skip: (req) => !req.path.startsWith('/data') && !req.path.startsWith('/full') && !req.path.startsWith('/download'),
});
app.use('/api/export', exportLimiter, authenticate, tenantScope, exportRoutes);
app.use('/api/books', authenticate, tenantScope, bookRoutes);
app.use('/api', authenticate, tenantScope, uploadRoutes);

// Protected file serving — auth check + tenant validation
import path from 'path';
app.use('/uploads/', (req, res, next) => {
  if (!req.headers.authorization && req.query.token) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  next();
}, (req, res, next) => {
  // Try main auth first, fall back to portal auth
  authenticate(req, res, (err) => {
    if (err || !req.user) {
      // Try portal auth
      import('./middleware/portal-auth.js').then(({ portalAuthenticate }) => {
        portalAuthenticate(req, res, (portalErr) => {
          if (portalErr || !req.portal) return res.status(401).json({ error: 'Authentication required' });
          req.tenantId = req.portal.tenantId;
          next();
        });
      });
    } else {
      tenantScope(req, res, next);
    }
  });
}, async (req, res, next) => {
  // Validate that the requested file belongs to the user's tenant
  const filePath = req.path; // e.g. /contacts/{uuid}/photo.webp or /posts/{uuid}/media.webp
  const match = filePath.match(/^\/(contacts|posts|products|books)\/([a-f0-9-]+)\//);
  if (match) {
    const [, type, uuid] = match;
    const table = type === 'contacts' ? 'contacts'
      : type === 'posts' ? 'posts'
      : type === 'books' ? 'book_jobs'
      : 'gift_products';
    const record = await db(table).where({ uuid, tenant_id: req.tenantId }).first();
    if (!record) {
      return res.status(403).json({ error: 'Access denied' });
    }
    // Book cover files are only served to the book's owner
    if (type === 'books' && record.user_id !== req.user?.id) {
      return res.status(403).json({ error: 'Access denied' });
    }
    // Portal guests can never access book cover files
    if (type === 'books' && req.portal) {
      return res.status(403).json({ error: 'Access denied' });
    }
    // Portal guests: verify the file belongs to an allowed contact
    // Allow thumbnail avatars for all tenant contacts (needed for comment/reaction avatars)
    const isThumbnail = /\/_?photo_.*_thumb\.\w+$/.test(filePath);
    if (req.portal && type === 'contacts' && !isThumbnail && !req.portal.contactIds.includes(record.id)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    // Post media follows post visibility: main-app users only get files from
    // posts they can see (private/circle posts stay with their audience).
    if (!req.portal && type === 'posts') {
      const visible = await db('posts').where({ id: record.id })
        .modify(filterVisiblePosts(req)).first();
      if (!visible) return res.status(403).json({ error: 'Access denied' });
    }
    if (req.portal && type === 'posts') {
      // Portal guests only ever see shared, non-sensitive, non-deleted posts
      if (record.visibility !== 'shared' || record.is_sensitive || record.deleted_at) {
        return res.status(403).json({ error: 'Access denied' });
      }
      const postContact = record.contact_id;
      const tagged = await db('post_contacts').where({ post_id: record.id }).whereIn('contact_id', req.portal.contactIds).first();
      if (!req.portal.contactIds.includes(postContact) && !tagged) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
  }
  next();
}, express.static(path.join(process.cwd(), '..', 'uploads'), {
  maxAge: '1d',
  setHeaders: (res) => {
    res.set('Cache-Control', 'private, max-age=86400');
  },
}));

// Error handler (must be last)
app.use(errorHandler);

export default app;
