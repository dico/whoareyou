import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import { db } from '../db.js';
import { AppError } from '../utils/errors.js';
import { config } from '../config/index.js';
import { getSetting, setSetting } from '../utils/settings.js';
import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import { getCountryForIp } from '../services/geolocation.js';
import { getClientIp } from '../utils/ip.js';
import { logAuditFromReq } from '../utils/audit.js';
import { backupManifest, backupMedia, readBackup, withoutSurprises } from '../domain/export/backup.ts';
import { requirePermission } from '../domain/auth/permissions.ts';
import { requireMember } from '../domain/contacts/access.ts';
import { surpriseSecrets } from '../domain/gifts/access.ts';
import { ctxFromRequest } from '../platform/ctx.ts';

async function createExportLog(req, exportType) {
  try {
    const ip = getClientIp(req);
    let countryCode = null;
    try {
      const cc = await getCountryForIp(ip);
      if (cc && cc.length === 2) countryCode = cc;
    } catch {}
    const [logId] = await db('export_log').insert({
      tenant_id: req.tenantId,
      user_id: req.user.id,
      export_type: exportType,
      status: 'started',
      encrypted: 0,
      ip_address: ip || null,
      country_code: countryCode || null,
    });
    return logId;
  } catch (err) {
    console.error('Export log create failed:', err.message);
    return null;
  }
}

async function updateExportLog(logId, updates) {
  if (!logId) return;
  try {
    await db('export_log').where({ id: logId }).update(updates);
  } catch (err) {
    console.error('Export log update failed:', err.message);
  }
}

const router = Router();

// AES-256-GCM encryption for export files
function encryptBuffer(buffer, password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.pbkdf2Sync(password, salt, 310000, 32, 'sha256');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Format: salt (16) + iv (12) + authTag (16) + encrypted data
  return Buffer.concat([salt, iv, authTag, encrypted]);
}

function encryptFile(inputPath, outputPath, password) {
  const data = fs.readFileSync(inputPath);
  const encrypted = encryptBuffer(data, password);
  fs.writeFileSync(outputPath, encrypted);
}

// The encryption password is per household. v1 kept one for the whole server
// (export_encryption_password), which an admin of any household could change; it still
// applies to a household that has not set its own.
const PASSWORD_KEY = 'export_encryption_password';

async function encryptionPassword(tenantId) {
  const own = await getSetting(`${PASSWORD_KEY}:${tenantId}`, null);
  if (own !== null) return own;
  return getSetting(PASSWORD_KEY, '');
}

// In-memory job tracker (short-lived, cleaned up automatically)
const exportJobs = new Map();

// Cleanup old temp files (> 1 hour)
function cleanupOldExports() {
  const tempDir = path.join(config.uploads?.dir || '/app/uploads', 'temp');
  if (!fs.existsSync(tempDir)) return;
  const now = Date.now();
  for (const file of fs.readdirSync(tempDir)) {
    if (!file.startsWith('export-')) continue;
    const filePath = path.join(tempDir, file);
    try {
      const stat = fs.statSync(filePath);
      if (now - stat.mtimeMs > 3600000) fs.unlinkSync(filePath);
    } catch {}
  }
  // Clean stale jobs from memory
  for (const [id, job] of exportJobs) {
    if (now - job.createdAt > 3600000) exportJobs.delete(id);
  }
}

// ── Helper: query all tenant data ──

async function queryAllData(tenantId, surprises) {
  // Contacts with photos and fields
  const contacts = await db('contacts')
    .where({ tenant_id: tenantId }).whereNull('deleted_at')
    .select('uuid', 'first_name', 'last_name', 'nickname', 'birth_day', 'birth_month', 'birth_year',
      'deceased_date', 'how_we_met', 'notes', 'is_favorite', 'visibility',
      'last_contacted_at', 'created_at', 'updated_at');

  const contactIds = await db('contacts').where({ tenant_id: tenantId }).whereNull('deleted_at').select('id', 'uuid');
  const idToUuid = new Map(contactIds.map(c => [c.id, c.uuid]));
  const uuidToId = new Map(contactIds.map(c => [c.uuid, c.id]));

  const contactPhotos = await db('contact_photos')
    .where({ tenant_id: tenantId })
    .select('contact_id', 'file_path', 'thumbnail_path', 'is_primary', 'caption', 'taken_at', 'sort_order');

  const contactFields = await db('contact_fields')
    .join('contact_field_types', 'contact_fields.field_type_id', 'contact_field_types.id')
    .whereIn('contact_fields.contact_id', [...idToUuid.keys()])
    .select('contact_fields.contact_id', 'contact_field_types.name as type', 'contact_fields.value', 'contact_fields.label');

  // Attach photos and fields to contacts
  const photosByContact = new Map();
  for (const p of contactPhotos) {
    if (!photosByContact.has(p.contact_id)) photosByContact.set(p.contact_id, []);
    photosByContact.get(p.contact_id).push({ file_path: p.file_path, thumbnail_path: p.thumbnail_path, is_primary: p.is_primary, caption: p.caption, taken_at: p.taken_at, sort_order: p.sort_order });
  }
  const fieldsByContact = new Map();
  for (const f of contactFields) {
    if (!fieldsByContact.has(f.contact_id)) fieldsByContact.set(f.contact_id, []);
    fieldsByContact.get(f.contact_id).push({ type: f.type, value: f.value, label: f.label });
  }

  const contactsExport = contacts.map(c => {
    const id = uuidToId.get(c.uuid);
    return { ...c, photos: photosByContact.get(id) || [], fields: fieldsByContact.get(id) || [] };
  });

  // Relationships
  const relationships = await db('relationships')
    .join('relationship_types', 'relationships.relationship_type_id', 'relationship_types.id')
    .join('contacts as c1', 'relationships.contact_id', 'c1.id')
    .join('contacts as c2', 'relationships.related_contact_id', 'c2.id')
    .where({ 'relationships.tenant_id': tenantId })
    .select('c1.uuid as contact_uuid', 'c2.uuid as related_contact_uuid',
      'relationship_types.name as type', 'relationship_types.inverse_name',
      'relationships.start_date', 'relationships.end_date', 'relationships.notes');

  // Posts with media, comments, reactions
  const posts = await db('posts')
    .where({ tenant_id: tenantId }).whereNull('deleted_at')
    .select('id', 'uuid', 'body', 'post_date', 'contact_id', 'company_id', 'visibility', 'circle_id', 'created_at');

  const circleRows = await db('visibility_circles').where({ tenant_id: tenantId }).select('id', 'name');
  const circleNames = new Map(circleRows.map(c => [c.id, c.name]));

  const postIds = posts.map(p => p.id);

  const postMedia = postIds.length ? await db('post_media')
    .whereIn('post_id', postIds)
    .select('post_id', 'file_path', 'thumbnail_path', 'file_type', 'original_name') : [];

  const postComments = postIds.length ? await db('post_comments')
    .whereIn('post_id', postIds)
    .select('post_id', 'body', 'contact_id', 'created_at') : [];

  const postReactions = postIds.length ? await db('post_reactions')
    .whereIn('post_id', postIds)
    .select('post_id', 'emoji', 'contact_id') : [];

  const postContacts = postIds.length ? await db('post_contacts')
    .whereIn('post_id', postIds)
    .select('post_id', 'contact_id') : [];

  const postLinkPreviews = postIds.length ? await db('post_link_previews')
    .whereIn('post_id', postIds)
    .select('post_id', 'url', 'title', 'description', 'image_url', 'site_name') : [];

  // Build post ID → uuid map
  const postIdToUuid = new Map(posts.map(p => [p.id, p.uuid]));

  // Company IDs for resolving
  const companyIds = await db('companies').where({ tenant_id: tenantId }).select('id', 'uuid');
  const companyIdToUuid = new Map(companyIds.map(c => [c.id, c.uuid]));

  const postsExport = posts.map(p => ({
    uuid: p.uuid,
    body: p.body,
    post_date: p.post_date,
    contact_uuid: idToUuid.get(p.contact_id) || null,
    company_uuid: companyIdToUuid.get(p.company_id) || null,
    visibility: p.visibility,
    circle: p.visibility === 'circle' ? circleNames.get(p.circle_id) || null : null,
    created_at: p.created_at,
    media: postMedia.filter(m => m.post_id === p.id).map(m => ({ file_path: m.file_path, thumbnail_path: m.thumbnail_path, file_type: m.file_type, original_name: m.original_name })),
    comments: postComments.filter(c => c.post_id === p.id).map(c => ({ body: c.body, contact_uuid: idToUuid.get(c.contact_id) || null, created_at: c.created_at })),
    reactions: postReactions.filter(r => r.post_id === p.id).map(r => ({ emoji: r.emoji, contact_uuid: idToUuid.get(r.contact_id) || null })),
    tagged_contacts: postContacts.filter(tc => tc.post_id === p.id).map(tc => idToUuid.get(tc.contact_id)).filter(Boolean),
    link_preview: postLinkPreviews.find(lp => lp.post_id === p.id) || null,
  }));

  // Companies/Groups
  const companies = await db('companies')
    .where({ tenant_id: tenantId })
    .select('uuid', 'name', 'type', 'description', 'industry', 'website', 'phone', 'email',
      'notes', 'org_number', 'logo_path', 'address', 'latitude', 'longitude', 'parent_id', 'created_at');

  const companyPhotos = await db('company_photos')
    .where({ tenant_id: tenantId })
    .select('company_id', 'file_path', 'thumbnail_path', 'is_primary', 'caption', 'taken_at');

  const contactCompanies = await db('contact_companies')
    .where({ tenant_id: tenantId })
    .select('contact_id', 'company_id', 'title', 'start_date', 'end_date');

  const companiesExport = companies.map(c => {
    const compId = companyIds.find(ci => ci.uuid === c.uuid)?.id;
    return {
      ...c,
      parent_uuid: compId ? companyIdToUuid.get(companies.find(p => { const pid = companyIds.find(ci => ci.uuid === p.uuid)?.id; return pid === c.parent_id; })?.parent_id) : null,
      photos: companyPhotos.filter(p => p.company_id === compId).map(p => ({ file_path: p.file_path, thumbnail_path: p.thumbnail_path, is_primary: p.is_primary, caption: p.caption, taken_at: p.taken_at })),
      members: contactCompanies.filter(cc => cc.company_id === compId).map(cc => ({ contact_uuid: idToUuid.get(cc.contact_id), title: cc.title, start_date: cc.start_date, end_date: cc.end_date })),
    };
  });

  // Fix parent_uuid properly
  const companyUuidById = new Map(companyIds.map(c => [c.id, c.uuid]));
  for (const c of companiesExport) {
    const orig = companies.find(oc => oc.uuid === c.uuid);
    c.parent_uuid = orig?.parent_id ? companyUuidById.get(orig.parent_id) || null : null;
    delete c.parent_id;
  }

  // Labels
  const labels = await db('labels').where({ tenant_id: tenantId })
    .select('name', 'color', 'category', 'id');
  const contactLabels = await db('contact_labels')
    .whereIn('label_id', labels.map(l => l.id))
    .select('label_id', 'contact_id');

  const labelsExport = labels.map(l => ({
    name: l.name, color: l.color, category: l.category,
    contacts: contactLabels.filter(cl => cl.label_id === l.id).map(cl => idToUuid.get(cl.contact_id)).filter(Boolean),
  }));

  // Addresses
  const addresses = await db('addresses').where({ tenant_id: tenantId })
    .select('id', 'street', 'city', 'postal_code', 'country', 'latitude', 'longitude', 'created_at');
  const contactAddresses = await db('contact_addresses')
    .whereIn('address_id', addresses.map(a => a.id))
    .select('address_id', 'contact_id', 'label', 'is_primary', 'moved_in_at', 'moved_out_at');

  const addressesExport = addresses.map(a => ({
    id: a.id, street: a.street, city: a.city, postal_code: a.postal_code, country: a.country,
    latitude: a.latitude, longitude: a.longitude, created_at: a.created_at,
    residents: contactAddresses.filter(ca => ca.address_id === a.id).map(ca => ({
      contact_uuid: idToUuid.get(ca.contact_id), label: ca.label, is_primary: ca.is_primary,
      moved_in_at: ca.moved_in_at, moved_out_at: ca.moved_out_at,
    })),
  }));

  // Life events
  const lifeEvents = await db('life_events')
    .join('life_event_types', 'life_events.event_type_id', 'life_event_types.id')
    .where({ 'life_events.tenant_id': tenantId })
    .select('life_events.id', 'life_events.contact_id', 'life_event_types.name as type',
      'life_events.event_date', 'life_events.description', 'life_events.remind_annually');
  const lifeEventContacts = await db('life_event_contacts')
    .whereIn('life_event_id', lifeEvents.map(e => e.id))
    .select('life_event_id', 'contact_id');

  const lifeEventsExport = lifeEvents.map(e => ({
    type: e.type, event_date: e.event_date, description: e.description, remind_annually: e.remind_annually,
    contact_uuid: idToUuid.get(e.contact_id),
    linked_contacts: lifeEventContacts.filter(lc => lc.life_event_id === e.id).map(lc => idToUuid.get(lc.contact_id)).filter(Boolean),
  }));

  // Reminders
  const reminders = await db('reminders').where({ tenant_id: tenantId })
    .select('contact_id', 'title', 'reminder_date', 'is_recurring', 'is_completed', 'created_at');
  const remindersExport = reminders.map(r => ({
    ...r, contact_uuid: idToUuid.get(r.contact_id), contact_id: undefined,
  }));

  // Gifts
  const giftEvents = await db('gift_events').where({ tenant_id: tenantId })
    .select('id', 'uuid', 'name', 'event_type', 'event_date', 'honoree_contact_id', 'notes', 'budget');
  // Not the gifts that are a surprise for the one who exports (domain/gifts/access.ts)
  const giftProducts = (await db('gift_products').where({ tenant_id: tenantId })
    .select('id', 'uuid', 'name', 'description', 'url', 'image_url', 'default_price', 'currency_code', 'is_amount'))
    .filter(p => !surprises.products.has(p.id));
  const giftProductLinks = await db('gift_product_links')
    .whereIn('product_id', giftProducts.map(p => p.id))
    .select('product_id', 'store_name', 'url', 'price');
  const giftOrders = (await db('gift_orders').where({ tenant_id: tenantId })
    .select('id', 'uuid', 'event_id', 'product_id', 'title', 'status', 'order_type', 'price', 'currency_code', 'notes', 'visibility'))
    .filter(o => !surprises.orders.has(o.id));
  const giftParticipants = await db('gift_order_participants')
    .whereIn('order_id', giftOrders.map(o => o.id))
    .select('order_id', 'contact_id', 'company_id', 'role');
  const giftWishlists = await db('gift_wishlists').where({ tenant_id: tenantId })
    .select('id', 'uuid', 'contact_id', 'name', 'is_default', 'visibility');
  const giftWishlistItems = await db('gift_wishlist_items')
    .whereIn('wishlist_id', giftWishlists.map(w => w.id))
    .select('id', 'wishlist_id', 'product_id', 'title', 'priority', 'notes', 'is_fulfilled', 'fulfilled_by_order_id');
  for (const i of giftWishlistItems) {
    if (surprises.wishes.has(i.id) || surprises.orders.has(i.fulfilled_by_order_id)) i.is_fulfilled = 0;
  }

  const productUuidById = new Map(giftProducts.map(p => [p.id, p.uuid]));
  const eventUuidById = new Map(giftEvents.map(e => [e.id, e.uuid]));

  const giftsExport = {
    events: giftEvents.map(e => ({
      uuid: e.uuid, name: e.name, event_type: e.event_type, event_date: e.event_date,
      honoree_contact_uuid: idToUuid.get(e.honoree_contact_id) || null, notes: e.notes,
    })),
    products: giftProducts.map(p => ({
      uuid: p.uuid, name: p.name, description: p.description, url: p.url, image_url: p.image_url,
      default_price: p.default_price, currency_code: p.currency_code, is_amount: Boolean(p.is_amount),
      links: giftProductLinks.filter(l => l.product_id === p.id).map(l => ({ store_name: l.store_name, url: l.url, price: l.price })),
    })),
    orders: giftOrders.map(o => ({
      uuid: o.uuid, event_uuid: eventUuidById.get(o.event_id) || null,
      product_uuid: productUuidById.get(o.product_id) || null,
      title: o.title, status: o.status, order_type: o.order_type, price: o.price, currency_code: o.currency_code,
      notes: o.notes, visibility: o.visibility,
      participants: giftParticipants.filter(p => p.order_id === o.id).map(p => ({
        contact_uuid: p.contact_id ? idToUuid.get(p.contact_id) : null,
        company_uuid: p.company_id ? companyIdToUuid.get(p.company_id) : null,
        role: p.role,
      })),
    })),
    wishlists: giftWishlists.map(w => ({
      uuid: w.uuid, contact_uuid: idToUuid.get(w.contact_id), name: w.name, is_default: w.is_default, visibility: w.visibility,
      items: giftWishlistItems.filter(i => i.wishlist_id === w.id).map(i => ({
        product_uuid: productUuidById.get(i.product_id) || null, title: i.title, priority: i.priority, notes: i.notes, is_fulfilled: i.is_fulfilled,
      })),
    })),
  };

  return {
    contacts: contactsExport,
    relationships,
    posts: postsExport,
    companies: companiesExport,
    labels: labelsExport,
    addresses: addressesExport,
    lifeEvents: lifeEventsExport,
    reminders: remindersExport,
    gifts: giftsExport,
  };
}

// The JSON part of an export, the same for both kinds: v1's readable files (people,
// posts and the rest with uuids) and, under tables/, every table of the household with
// all its columns (domain/export/tables.ts), which is the complete backup.
// `surprises`: what the surprise rule hides from the one who exports (surpriseSecrets).
async function buildDataZip(tenantId, format, surprises) {
  const data = await queryAllData(tenantId, surprises);
  const backup = withoutSurprises(await readBackup(tenantId), surprises);

  const manifest = {
    version: '2.0',
    exportDate: new Date().toISOString(),
    format,
    stats: {
      contacts: data.contacts.length,
      relationships: data.relationships.length,
      posts: data.posts.length,
      companies: data.companies.length,
      labels: data.labels.length,
      addresses: data.addresses.length,
      lifeEvents: data.lifeEvents.length,
      reminders: data.reminders.length,
      giftEvents: data.gifts.events.length,
      giftProducts: data.gifts.products.length,
      giftOrders: data.gifts.orders.length,
    },
    ...backupManifest(backup),
  };

  const json = (value) => Buffer.from(JSON.stringify(value, null, 2));
  const zip = new AdmZip();
  zip.addFile('manifest.json', json(manifest));
  zip.addFile('contacts.json', json(data.contacts));
  zip.addFile('relationships.json', json(data.relationships));
  zip.addFile('posts.json', json(data.posts));
  zip.addFile('companies.json', json(data.companies));
  zip.addFile('labels.json', json(data.labels));
  zip.addFile('addresses.json', json(data.addresses));
  zip.addFile('life-events.json', json(data.lifeEvents));
  zip.addFile('reminders.json', json(data.reminders));
  zip.addFile('gifts.json', json(data.gifts));
  for (const [table, rows] of Object.entries(backup.tables)) {
    zip.addFile(`tables/${table}.json`, json(rows));
  }
  return { zip, data, backup };
}

// Collect all media file paths from the data (exclude thumbnails to reduce size)
function collectMediaPaths(data) {
  const paths = new Set();
  for (const c of data.contacts) {
    for (const p of c.photos) { paths.add(p.file_path); }
  }
  for (const p of data.posts) {
    for (const m of p.media) { paths.add(m.file_path); }
  }
  for (const c of data.companies) {
    if (c.logo_path) paths.add(c.logo_path);
    for (const p of c.photos) { paths.add(p.file_path); }
  }
  return [...paths].filter(Boolean);
}

// ── GET /api/export/encryption — get encryption status ──

router.get('/encryption', requireExport, async (req, res, next) => {
  try {
    const pass = await encryptionPassword(req.tenantId);
    res.json({ configured: !!pass });
  } catch (err) { next(err); }
});

// ── PUT /api/export/encryption — set encryption password ──

router.put('/encryption', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    const { password } = req.body;
    if (password === undefined) return res.status(400).json({ error: 'password is required' });
    if (typeof password !== 'string' || password.length > 200) {
      return res.status(400).json({ error: 'password must be a string of at most 200 characters' });
    }
    await setSetting(`${PASSWORD_KEY}:${req.tenantId}`, password);
    exportAudit(req, 'export.encryption', { enabled: !!password });
    res.json({ configured: !!password, message: password ? 'Encryption password set' : 'Encryption disabled' });
  } catch (err) { next(err); }
});

// ── GET /api/export/log — export history ──

router.get('/log', requireAdmin, async (req, res, next) => {
  try {
    const logs = await db('export_log')
      .where({ 'export_log.tenant_id': req.tenantId })
      .join('users', 'export_log.user_id', 'users.id')
      .select(
        'export_log.export_type', 'export_log.status', 'export_log.encrypted', 'export_log.ip_address',
        'export_log.country_code', 'export_log.filename', 'export_log.file_size',
        'export_log.created_at',
        'users.first_name as user_first', 'users.last_name as user_last'
      )
      .orderBy('export_log.created_at', 'desc')
      .limit(50);
    res.json({ logs });
  } catch (err) { next(err); }
});

// ── GET /api/export/data — instant JSON-only ZIP download ──

// Exports contain the whole household — including other members' private
// and circle-only posts — so they are a backup tool for admins only: no role
// can be given 'export', and a grant stored before that is ignored
// (ACTION_SCOPES in shared/contracts/src/permissions.ts). The encryption
// password, skipping it, and the log (with IP addresses) are admins' too.
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
  next();
}

function requireExport(req, res, next) {
  requirePermission(ctxFromRequest(req), 'export').then(() => next(), next);
}

// The security log (audit_log) next to export_log: a full export started, a file downloaded,
// the encryption password set or removed (docs/security.md «Audit log»).
function exportAudit(req, action, details) {
  logAuditFromReq(req, { action, userId: req.user.id, tenantId: req.tenantId, details });
}

// An export leaves out the gifts that are a surprise for whoever makes it, admins too
// (docs/security-access.md «Gifts are secret from their recipients»).
function surprisesFor(req) {
  return surpriseSecrets(requireMember(ctxFromRequest(req)));
}

router.get('/data', requireExport, async (req, res, next) => {
  const logId = await createExportLog(req, 'data');
  try {
    const { zip } = await buildDataZip(req.tenantId, 'data-only', await surprisesFor(req));
    const today = new Date().toISOString().split('T')[0];

    let buffer = zip.toBuffer();
    const skipEncryption = req.query.skip_encryption === 'true' && req.user.role === 'admin';
    const encPassword = skipEncryption ? '' : await encryptionPassword(req.tenantId);
    const encrypted = !!encPassword;

    if (encrypted) {
      buffer = encryptBuffer(buffer, encPassword);
    }

    const ext = encrypted ? 'zip.enc' : 'zip';
    res.set({
      'Content-Type': encrypted ? 'application/octet-stream' : 'application/zip',
      'Content-Disposition': `attachment; filename="whoareyou-export-${today}.${ext}"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
    exportAudit(req, 'export.download', { type: 'data', encrypted });
    updateExportLog(logId, { status: 'downloaded', encrypted: encrypted ? 1 : 0, filename: `whoareyou-export-${today}.${ext}`, file_size: buffer.length });
  } catch (err) {
    updateExportLog(logId, { status: 'failed' });
    next(err);
  }
});

// ── POST /api/export/full — start full export with media ──

router.post('/full', requireExport, async (req, res, next) => {
  try {
    // Rate limit: one active job per user
    for (const [id, job] of exportJobs) {
      if (job.userId === req.user.id && job.tenantId === req.tenantId && job.status === 'running') {
        return res.json({ jobId: id, status: 'running', progress: job.progress });
      }
    }

    cleanupOldExports();

    const jobId = uuidv4();
    const skipEncryption = !!req.body?.skip_encryption && req.user.role === 'admin';
    const surprises = await surprisesFor(req);
    const logId = await createExportLog(req, 'full');
    const job = { userId: req.user.id, tenantId: req.tenantId, status: 'running', progress: 0, filePath: null, createdAt: Date.now(), skipEncryption, logId, surprises };
    exportJobs.set(jobId, job);
    exportAudit(req, 'export.start', { type: 'full' });

    res.json({ jobId, status: 'running', progress: 0 });

    // Run in background (don't await)
    runFullExport(jobId, job, req.tenantId).catch(err => {
      job.status = 'failed';
      job.error = err.message;
      updateExportLog(job.logId, { status: 'failed' });
    });
  } catch (err) { next(err); }
});

async function runFullExport(jobId, job, tenantId) {
  const uploadsDir = config.uploads?.dir || '/app/uploads';
  const tempDir = path.join(uploadsDir, 'temp');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  job.progress = 10;
  const { zip, data, backup } = await buildDataZip(tenantId, 'full', job.surprises);

  job.progress = 50;

  // Add media files: v1's list, and the backup's (which has the trash too)
  const mediaPaths = [...new Set([...collectMediaPaths(data), ...backupMedia(backup)])];
  let processed = 0;
  for (const mediaPath of mediaPaths) {
    // mediaPath is like /uploads/contacts/uuid/file.webp
    const relativePath = mediaPath.replace(/^\/uploads\//, '');
    const absolutePath = path.join(uploadsDir, relativePath);
    if (fs.existsSync(absolutePath)) {
      zip.addLocalFile(absolutePath, 'media/' + path.dirname(relativePath));
    }
    processed++;
    job.progress = 50 + Math.floor((processed / mediaPaths.length) * 45);
  }

  const zipPath = path.join(tempDir, `export-${jobId}.zip`);
  zip.writeZip(zipPath);

  // Encrypt if password is set and not skipped
  const encPassword = job.skipEncryption ? '' : await encryptionPassword(tenantId);
  if (encPassword) {
    const encPath = zipPath + '.enc';
    encryptFile(zipPath, encPath, encPassword);
    fs.unlinkSync(zipPath);
    job.filePath = encPath;
    job.encrypted = true;
  } else {
    job.filePath = zipPath;
    job.encrypted = false;
  }

  job.status = 'complete';
  job.progress = 100;

  // Update log with ready status and file size
  const fileSize = fs.existsSync(job.filePath) ? fs.statSync(job.filePath).size : 0;
  updateExportLog(job.logId, { status: 'ready', encrypted: job.encrypted ? 1 : 0, file_size: fileSize });
}

// ── GET /api/export/status/:jobId — poll job status ──

router.get('/status/:jobId', (req, res) => {
  const job = exportJobs.get(req.params.jobId);
  if (!job || job.userId !== req.user.id || job.tenantId !== req.tenantId) {
    return res.status(404).json({ error: 'Job not found' });
  }
  res.json({ status: job.status, progress: job.progress, encrypted: job.encrypted || false });
});

// ── GET /api/export/download/:jobId — download completed ZIP ──

router.get('/download/:jobId', (req, res) => {
  const job = exportJobs.get(req.params.jobId);
  if (!job || job.userId !== req.user.id || job.tenantId !== req.tenantId) {
    return res.status(404).json({ error: 'Job not found' });
  }
  if (job.status !== 'complete' || !job.filePath) {
    return res.status(400).json({ error: 'Export not ready' });
  }

  const today = new Date().toISOString().split('T')[0];
  const ext = job.encrypted ? 'zip.enc' : 'zip';
  const filename = `whoareyou-full-export-${today}.${ext}`;
  const fileSize = fs.existsSync(job.filePath) ? fs.statSync(job.filePath).size : 0;
  res.download(job.filePath, filename, (err) => {
    if (!err) {
      updateExportLog(job.logId, { status: 'downloaded', filename });
      exportAudit(req, 'export.download', { type: 'full', encrypted: !!job.encrypted });
    }
    // Clean up after download (or on error)
    try { fs.unlinkSync(job.filePath); } catch {}
    exportJobs.delete(req.params.jobId);
  });
});

export default router;
