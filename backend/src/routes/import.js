import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import AdmZip from 'adm-zip';
import { db } from '../db.js';
import { AppError } from '../utils/errors.js';
import { processImage, extractImageMetadata } from '../services/image.js';
import { config } from '../config/index.js';
import { checkZipSize } from '../utils/zip-limits.js';
import { asSource, ctxFromRequest } from '../platform/ctx.ts';
import { markMentioned } from '../domain/contacts/service.ts';
import { visibleContacts } from '../domain/contacts/access.ts';
import { visiblePosts } from '../domain/posts/access.ts';
import {
  createPost, importComment, importReaction, markImportSynced, repairImportedPost,
} from '../domain/posts/service.ts';

// Posts from an import go through domain/posts like any other, as source
// 'import': nobody is notified about them (events/subscribers/notifications.ts).
const importCtx = (req) => asSource(ctxFromRequest(req), 'import');

// A person of the household the caller may see (visibility, sensitive mode), or undefined
const findContact = (req, uuid) => db('contacts')
  .where('contacts.uuid', uuid)
  .modify(visibleContacts(ctxFromRequest(req)))
  .first();

const router = Router();

// The import is for the household's admin, every route (docs/security-access.md), and before
// multer takes a ZIP. It sees and touches only what the admin may see.
router.use((req, res, next) => {
  if (req.user.role !== 'admin') return next(new AppError('Admin access required', 403));
  next();
});

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
const VIDEO_EXTS = ['.mp4', '.mov', '.avi', '.webm'];

const uploadZip = multer({
  dest: path.join(config.uploads.dir, 'temp'),
  limits: { fileSize: 1024 * 1024 * 1024 }, // 1 GB for ZIP files
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/zip' || file.mimetype === 'application/x-zip-compressed' || file.originalname.endsWith('.zip')) {
      cb(null, true);
    } else {
      cb(new AppError('Only ZIP files are allowed', 400));
    }
  },
});

// POST /api/import/momentgarden — import MomentGarden ZIP export
router.post('/momentgarden', uploadZip.single('zip'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError('No ZIP file uploaded', 400);
    if (!req.body.contact_uuid) throw new AppError('contact_uuid is required', 400);

    const contact = await findContact(req, req.body.contact_uuid);
    if (!contact) throw new AppError('Contact not found', 404);
    const ctx = importCtx(req);

    // Extract ZIP
    const zip = new AdmZip(req.file.path);
    const entries = zip.getEntries();
    checkZipSize(entries);

    // Find captions.txt
    const captionsEntry = entries.find(e => e.entryName.endsWith('captions.txt'));
    if (!captionsEntry) throw new AppError('No captions.txt found in ZIP', 400);

    const captionsText = captionsEntry.getData().toString('utf8');
    const lines = captionsText.trim().split('\n').filter(l => l.trim());

    // Parse captions: "DATE TIME : FILENAME : CAPTION" (caption may be empty)
    const moments = [];
    for (const line of lines) {
      const parts = line.split(' : ');
      if (parts.length >= 2) {
        moments.push({
          date: parts[0].trim(),
          filename: parts[1].trim(),
          caption: parts.length >= 3 ? parts.slice(2).join(' : ').trim() : '',
        });
      }
    }

    // Check for files in ZIP not listed in captions.txt
    const captionedFiles = new Set(moments.map(m => m.filename));
    const uncaptionedFiles = [];
    for (const entry of entries) {
      const name = entry.entryName.split('/').pop();
      if (!name || entry.isDirectory || name === 'captions.txt') continue;
      const ext = name.split('.').pop().toLowerCase();
      if (!['jpg','jpeg','png','gif','webp','mp4','mov','avi'].includes(ext)) continue;
      if (!captionedFiles.has(name)) {
        uncaptionedFiles.push(name);
      }
    }

    // Build a map of ZIP entries by filename for quick lookup
    const fileMap = new Map();
    for (const entry of entries) {
      const name = entry.entryName.split('/').pop();
      if (name && !entry.isDirectory) fileMap.set(name, entry);
    }

    // Fetch existing imported filenames for this contact to detect duplicates
    const existingMedia = await db('post_media')
      .join('posts', 'post_media.post_id', 'posts.id')
      .where({ 'posts.contact_id': contact.id, 'posts.tenant_id': req.tenantId })
      .whereNotNull('post_media.original_name')
      .select('post_media.original_name');
    const importedNames = new Set(existingMedia.map(m => m.original_name));

    // Find orphaned posts (have caption text but no media — failed previous import),
    // among the posts the admin may see: files are added to them
    const orphanedPosts = await db('posts')
      .where({ contact_id: contact.id })
      .modify(visiblePosts(ctx))
      .whereNotExists(db('post_media').whereRaw('post_media.post_id = posts.id'))
      .select('id', 'body', 'post_date');
    const orphanByCaption = new Map();
    for (const op of orphanedPosts) {
      if (op.body) orphanByCaption.set(op.body.trim(), op);
    }

    let postsCreated = 0;
    let mediaImported = 0;
    let repaired = 0;
    let skipped = 0;
    let duplicates = 0;
    const skippedFiles = [];

    for (const moment of moments) {
      const ext = path.extname(moment.filename).toLowerCase();
      const isImage = IMAGE_EXTS.includes(ext);
      const isVideo = VIDEO_EXTS.includes(ext);

      if (!isImage && !isVideo) {
        skippedFiles.push({ file: moment.filename, reason: 'unsupported' });
        skipped++;
        continue;
      }

      // Skip duplicates (already imported with media)
      if (importedNames.has(moment.filename)) { duplicates++; continue; }

      // Find the file in the ZIP
      const fileEntry = fileMap.get(moment.filename);
      if (!fileEntry) {
        skippedFiles.push({ file: moment.filename, reason: 'not_in_zip', caption: moment.caption?.slice(0, 60) });
        skipped++;
        continue;
      }

      // Mark as imported to prevent duplicates within same batch
      importedNames.add(moment.filename);

      // Check if an orphaned post exists with the same caption — repair it
      const orphan = orphanByCaption.get((moment.caption || '').trim());
      let postId, postUuid;

      if (orphan) {
        postId = orphan.id;
        const existing = await db('posts').where({ id: postId }).first();
        postUuid = existing.uuid;
        orphanByCaption.delete((moment.caption || '').trim());
      } else {
        // The new post's folder is named before the post is saved with its file
        postUuid = uuidv4();
      }

      // Extract file to temp, then process
      const tempPath = path.join(config.uploads.dir, 'temp', `mg_${Date.now()}_${moment.filename}`);
      const buffer = fileEntry.getData();
      await fs.writeFile(tempPath, buffer);

      try {
        let filePath, thumbnailPath, fileType;
        const outDir = `posts/${postUuid}`;

        if (isImage) {
          const processed = await processImage(tempPath, outDir, `media_0`);
          filePath = processed.filePath;
          thumbnailPath = processed.thumbnailPath;
          fileType = 'image/webp';
        } else {
          // Video — store as-is
          const destDir = path.join(config.uploads.dir, outDir);
          await fs.mkdir(destDir, { recursive: true });
          const destName = `video_0${ext}`;
          await fs.rename(tempPath, path.join(destDir, destName));
          filePath = `/uploads/${outDir}/${destName}`;
          thumbnailPath = null;
          fileType = `video/${ext.slice(1) === 'mov' ? 'quicktime' : ext.slice(1)}`;
        }

        // Extract MomentGarden moment ID from filename (e.g. "21483371_cipaybmd5uih6j0cphm684bgk.JPEG")
        const momentIdMatch = moment.filename.match(/^(\d+)_/);
        const externalId = momentIdMatch ? `mg:${momentIdMatch[1]}` : null;

        const media = {
          file_path: filePath,
          thumbnail_path: thumbnailPath,
          file_type: fileType,
          file_size: buffer.length,
          original_name: moment.filename,
          external_id: externalId,
          sort_order: 0,
        };
        if (orphan) {
          await repairImportedPost(ctx, postId, [media]);
          repaired++;
        } else {
          await createPost(ctx, {
            body: moment.caption || '',
            post_date: moment.date,
            about_contact_uuid: contact.uuid,
            visibility: 'shared',
          }, { uuid: postUuid, media: [media] });
          postsCreated++;
        }

        mediaImported++;
      } catch (err) {
        // Clean up the temp file; nothing was saved for this moment
        await fs.unlink(tempPath).catch(() => {});
        console.error(`MomentGarden import: failed to process ${moment.filename}:`, err.message);
        skippedFiles.push({ file: moment.filename, reason: 'processing_error', caption: moment.caption?.slice(0, 60), error: err.message });
        skipped++;
      }
    }

    // Import uncaptioned files (images in ZIP but not in captions.txt)
    // Build a sorted list of MG-ID → date from captioned moments for neighbor estimation
    const mgIdDates = moments
      .map(m => { const match = m.filename.match(/^(\d+)_/); return match ? { id: parseInt(match[1]), date: m.date } : null; })
      .filter(Boolean)
      .sort((a, b) => a.id - b.id);

    function estimateDateFromNeighbors(mgId) {
      if (!mgIdDates.length) return null;
      // Find nearest before and after
      let before = null, after = null;
      for (const m of mgIdDates) {
        if (m.id <= mgId) before = m;
        if (m.id >= mgId && !after) after = m;
      }
      if (before && after && before !== after) {
        // Interpolate between neighbors
        const ratio = (mgId - before.id) / (after.id - before.id);
        const t1 = new Date(before.date).getTime();
        const t2 = new Date(after.date).getTime();
        return new Date(t1 + ratio * (t2 - t1)).toISOString().split('T')[0];
      }
      return (before || after)?.date || null;
    }

    let uncaptionedImported = 0;
    for (const filename of uncaptionedFiles) {
      if (importedNames.has(filename)) continue;
      const fileEntry = fileMap.get(filename);
      if (!fileEntry) continue;

      const ext = path.extname(filename).toLowerCase();
      const isImage = IMAGE_EXTS.includes(ext);
      const isVideo = VIDEO_EXTS.includes(ext);
      if (!isImage && !isVideo) continue;

      importedNames.add(filename);
      const postUuid = uuidv4();

      const buffer = fileEntry.getData();
      const tempPath = path.join(config.uploads.dir, 'temp', `mg_${Date.now()}_${filename}`);
      await fs.mkdir(path.dirname(tempPath), { recursive: true });
      await fs.writeFile(tempPath, buffer);

      // Date priority: EXIF → neighbor estimation → today
      let postDate = null;
      if (isImage) {
        try {
          const meta = await extractImageMetadata(tempPath);
          if (meta.date) postDate = meta.date;
        } catch {}
      }
      if (!postDate) {
        const mgMatch = filename.match(/^(\d+)_/);
        if (mgMatch) postDate = estimateDateFromNeighbors(parseInt(mgMatch[1]));
      }
      if (!postDate) postDate = new Date().toISOString();

      try {
        let filePath, thumbnailPath, fileType;
        const outDir = `posts/${postUuid}`;
        if (isImage) {
          const processed = await processImage(tempPath, outDir, 'media_0');
          filePath = processed.filePath;
          thumbnailPath = processed.thumbnailPath;
          fileType = 'image/webp';
        } else {
          const destDir = path.join(config.uploads.dir, outDir);
          await fs.mkdir(destDir, { recursive: true });
          const destName = `video_0${ext}`;
          await fs.rename(tempPath, path.join(destDir, destName));
          filePath = `/uploads/${outDir}/${destName}`;
          thumbnailPath = null;
          fileType = `video/${ext.slice(1) === 'mov' ? 'quicktime' : ext.slice(1)}`;
        }

        const momentIdMatch = filename.match(/^(\d+)_/);
        const externalId = momentIdMatch ? `mg:${momentIdMatch[1]}` : null;

        await createPost(ctx, {
          body: '',
          post_date: postDate,
          about_contact_uuid: contact.uuid,
          visibility: 'shared',
        }, {
          uuid: postUuid,
          media: [{
            file_path: filePath, thumbnail_path: thumbnailPath,
            file_type: fileType, file_size: buffer.length,
            original_name: filename, external_id: externalId, sort_order: 0,
          }],
        });

        uncaptionedImported++;
        postsCreated++;
        mediaImported++;
      } catch (err) {
        await fs.unlink(tempPath).catch(() => {});
        skippedFiles.push({ file: filename, reason: 'processing_error', caption: '', error: err.message });
        skipped++;
      }
    }

    // Update last_contacted_at on the contact
    if (postsCreated) await markMentioned(db, [contact.id]);

    // Clean up uploaded ZIP
    await fs.unlink(req.file.path).catch(() => {});

    res.json({ posts_created: postsCreated, media_imported: mediaImported, repaired, skipped, duplicates, skipped_files: skippedFiles, uncaptioned_imported: uncaptionedImported });
  } catch (err) {
    // Clean up on error
    if (req.file?.path) await fs.unlink(req.file.path).catch(() => {});
    next(err);
  }
});

// GET /api/import/momentgarden/sync-ids — list moment IDs with sync status
// Query: ?contact_uuid=...&only_unsynced=true&limit=50
router.get('/momentgarden/sync-ids', async (req, res, next) => {
  try {
    if (!req.query.contact_uuid) throw new AppError('contact_uuid is required', 400);

    const contact = await findContact(req, req.query.contact_uuid);
    if (!contact) throw new AppError('Contact not found', 404);

    let query = db('post_media')
      .join('posts', 'post_media.post_id', 'posts.id')
      .where({ 'posts.contact_id': contact.id })
      .modify(visiblePosts(ctxFromRequest(req)))
      .whereNotNull('post_media.external_id')
      .where('post_media.external_id', 'like', 'mg:%');

    const allMedia = await query.clone().select('post_media.external_id', 'posts.id as post_id', 'post_media.id as media_id');

    const total = allMedia.length;
    const synced = allMedia.filter(m => m.external_id.includes(':synced')).length;
    const unsynced = total - synced;

    let moments = allMedia;
    if (req.query.only_unsynced === 'true') {
      moments = moments.filter(m => !m.external_id.includes(':synced'));
    }

    const limit = parseInt(req.query.limit) || 0;
    if (limit > 0) moments = moments.slice(0, limit);

    res.json({
      moments: moments.map(m => ({
        moment_id: m.external_id.replace('mg:', '').replace(':synced', ''),
        post_id: m.post_id,
        media_id: m.media_id,
        synced: m.external_id.includes(':synced'),
      })),
      total,
      synced,
      unsynced,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/import/momentgarden/discover-users — scan loves to find MG users + attempt contact matching
router.post('/momentgarden/discover-users', async (req, res, next) => {
  try {
    const { cookie, contact_uuid } = req.body;
    if (!cookie || !contact_uuid) throw new AppError('cookie and contact_uuid are required', 400);

    const contact = await findContact(req, contact_uuid);
    if (!contact) throw new AppError('Contact not found', 404);

    // Format cookie
    const cookieHeader = cookie.includes('CakeCookie') ? cookie : `CakeCookie%5BAuth%5D%5BUser%5D=${cookie}`;

    // Get moment IDs
    const mgMedia = await db('post_media')
      .join('posts', 'post_media.post_id', 'posts.id')
      .where({ 'posts.contact_id': contact.id })
      .modify(visiblePosts(ctxFromRequest(req)))
      .whereNotNull('post_media.external_id')
      .where('post_media.external_id', 'like', 'mg:%')
      .select('post_media.external_id');

    // Sample up to 20 moments to discover users
    const sampleIds = mgMedia
      .map(m => m.external_id.replace('mg:', ''))
      .sort(() => Math.random() - 0.5)
      .slice(0, 20);

    const usersMap = new Map(); // mg_user_id → { alias, nickname }

    for (const momentId of sampleIds) {
      try {
        const res = await fetch(`https://momentgarden.com/api/loves/?moment=${momentId}`, {
          headers: { 'Cookie': cookieHeader },
        });
        const data = await res.json();
        if (data.status === 1 && data.loves) {
          for (const love of data.loves) {
            if (!usersMap.has(love.user_id)) {
              usersMap.set(love.user_id, {
                mg_user_id: love.user_id,
                alias: love.alias?.trim() || '',
                nickname: love.nickname?.trim() || '',
              });
            }
          }
        }
      } catch {}
      await new Promise(r => setTimeout(r, 150));
    }

    // Also scan comments from a few moments
    for (const momentId of sampleIds.slice(0, 10)) {
      try {
        const res = await fetch(`https://momentgarden.com/comments/slideshow/${momentId}`, {
          headers: { 'Cookie': cookieHeader },
        });
        const html = await res.text();
        if (html && !html.includes('Invalid access')) {
          const matches = [...html.matchAll(/class='comment_title'>(.*?)<\/div>/g)];
          for (const m of matches) {
            const nick = m[1].trim();
            // Check if any existing user has this nickname
            const existing = [...usersMap.values()].find(u => u.nickname === nick);
            if (!existing) {
              usersMap.set(`comment_${nick}`, { mg_user_id: null, alias: '', nickname: nick });
            }
          }
        }
      } catch {}
      await new Promise(r => setTimeout(r, 150));
    }

    const mgUsers = [...usersMap.values()];

    // Attempt to match against the people the admin may see
    const allContacts = await db('contacts')
      .modify(visibleContacts(ctxFromRequest(req)))
      .select('id', 'uuid', 'first_name', 'last_name',
        db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`));

    // Get related contacts for the target contact (family, friends etc.) — these get priority
    const relatedIds = new Set();
    const rels = await db('relationships')
      .where({ tenant_id: req.tenantId })
      .where(function() { this.where('contact_id', contact.id).orWhere('related_contact_id', contact.id); })
      .select('contact_id', 'related_contact_id');
    for (const r of rels) {
      relatedIds.add(r.contact_id === contact.id ? r.related_contact_id : r.contact_id);
    }

    for (const mgUser of mgUsers) {
      if (!mgUser.alias && !mgUser.nickname) continue;

      // Strategy 1: Exact full name match (alias = "Veronica Karlsen")
      if (mgUser.alias) {
        const aliasLower = mgUser.alias.toLowerCase().trim();
        const match = allContacts.find(c =>
          `${c.first_name} ${c.last_name || ''}`.toLowerCase().trim() === aliasLower
        );
        if (match) {
          mgUser.suggested_contact = { uuid: match.uuid, first_name: match.first_name, last_name: match.last_name, avatar: match.avatar };
          continue;
        }
      }

      // Strategy 2: Exact first+last match with alias parts (for "Anne Lisbeth Johannesen" → first_name="Anne Lisbeth", last_name="Johannesen")
      if (mgUser.alias) {
        const parts = mgUser.alias.trim().split(/\s+/);
        for (let split = 1; split < parts.length; split++) {
          const first = parts.slice(0, split).join(' ').toLowerCase();
          const last = parts.slice(split).join(' ').toLowerCase();
          const match = allContacts.find(c =>
            c.first_name.toLowerCase() === first && c.last_name?.toLowerCase() === last
          );
          if (match) {
            mgUser.suggested_contact = { uuid: match.uuid, first_name: match.first_name, last_name: match.last_name, avatar: match.avatar };
            break;
          }
        }
        if (mgUser.suggested_contact) continue;
      }

      // Strategy 3: Fuzzy match — first_name contains search term, prioritize related contacts
      const searchTerms = [mgUser.alias, mgUser.nickname].filter(Boolean);
      for (const term of searchTerms) {
        const termLower = term.toLowerCase().trim();
        const matches = allContacts.filter(c => {
          const fullName = `${c.first_name} ${c.last_name || ''}`.toLowerCase().trim();
          return c.first_name.toLowerCase() === termLower
            || fullName === termLower
            || c.first_name.toLowerCase().startsWith(termLower)
            || termLower.startsWith(c.first_name.toLowerCase());
        });

        if (matches.length === 1) {
          mgUser.suggested_contact = { uuid: matches[0].uuid, first_name: matches[0].first_name, last_name: matches[0].last_name, avatar: matches[0].avatar };
          break;
        }

        // Multiple matches — prefer related contacts
        if (matches.length > 1) {
          const related = matches.find(c => relatedIds.has(c.id));
          if (related) {
            mgUser.suggested_contact = { uuid: related.uuid, first_name: related.first_name, last_name: related.last_name, avatar: related.avatar };
            break;
          }
        }
      }
    }

    res.json({ users: mgUsers, total_moments: mgMedia.length, sampled: sampleIds.length });
  } catch (err) {
    next(err);
  }
});

// POST /api/import/momentgarden/manual — add a single MG post manually
router.post('/momentgarden/manual', async (req, res, next) => {
  try {
    const { contact_uuid, author_contact_uuid, post_date, body, mg_moment_id } = req.body;
    if (!contact_uuid || !author_contact_uuid) throw new AppError('contact_uuid and author_contact_uuid required', 400);

    const contact = await findContact(req, contact_uuid);
    if (!contact) throw new AppError('Contact not found', 404);

    const authorContact = await findContact(req, author_contact_uuid);
    if (!authorContact) throw new AppError('Author contact not found', 404);

    // An MG marker in place of a file, so the sync can pick up likes and comments
    const marker = { file_path: '', thumbnail_path: null, file_type: 'text/plain', file_size: 0, external_id: `mg:${mg_moment_id}`, sort_order: 0 };
    const post = await createPost(importCtx(req), {
      body: body || '',
      post_date: post_date || null,
      about_contact_uuid: contact.uuid,
      visibility: 'shared',
    }, { authorContactId: authorContact.id, media: mg_moment_id ? [marker] : [] });

    res.status(201).json({ uuid: post.uuid, post_id: post.id });
  } catch (err) { next(err); }
});

// POST /api/import/momentgarden/cleanup is gone (decided 2026-12-08): an imported
// heart or comment without a person is stored like a member's own (user_id, no contact_id),
// so it could not be told apart from them, and the cleanup took everyone's.

// POST /api/import/momentgarden/sync-one — sync loves + comments for ONE moment, onto a
// post the admin may see (domain/posts importPost). Query: ?dry_run=true → only fetch.
router.post('/momentgarden/sync-one', async (req, res, next) => {
  try {
    const { cookie: rawCookie, moment_id, post_id, user_map } = req.body;
    if (!rawCookie || !moment_id || !post_id) throw new AppError('cookie, moment_id and post_id are required', 400);
    if (!/^\d+$/.test(String(moment_id))) throw new AppError('moment_id must be a number', 400);

    const dryRun = req.query.dry_run === 'true';
    const ctx = importCtx(req);
    // The post must be one the admin may see, before anything is fetched (404 otherwise)
    const target = await db('posts').where('posts.id', Number(post_id) || 0).modify(visiblePosts(ctx)).first('posts.id');
    if (!target) throw new AppError('Post not found', 404);
    const cookie = rawCookie.includes('CakeCookie') ? rawCookie : `CakeCookie%5BAuth%5D%5BUser%5D=${rawCookie}`;

    let loves = 0;
    const lovesData = [];
    const commentsData = [];

    // Fetch loves
    try {
      const lovesRes = await fetch(`https://momentgarden.com/api/loves/?moment=${moment_id}`, {
        headers: { 'Cookie': cookie },
      });
      const data = await lovesRes.json();

      if (data.status === 1 && data.loves?.length) {
        loves = data.loves.length;
        for (const love of data.loves) {
          lovesData.push({ user_id: love.user_id, alias: love.alias?.trim(), nickname: love.nickname?.trim() });
        }

        if (!dryRun) {
          // Create one reaction per unique MG user (mapped to contacts)
          for (const love of data.loves) {
            const nickname = love.nickname?.trim() || love.alias?.trim();
            const contactUuid = nickname && user_map?.[nickname];
            let contactId = null;
            if (contactUuid) {
              // user_map is user-supplied: only people of this household the admin may see
              const contact = await findContact(req, contactUuid);
              if (contact) contactId = contact.id;
            }
            // Once per person (the service skips one that is there)
            await importReaction(ctx, Number(post_id), contactId).catch(() => {});
          }
        }
      }
    } catch {}

    // Fetch comments
    let comments = 0;
    try {
      const commentsRes = await fetch(`https://momentgarden.com/comments/slideshow/${moment_id}`, {
        headers: { 'Cookie': cookie },
      });
      const html = await commentsRes.text();

      if (html && !html.includes('Invalid access')) {
        const matches = [...html.matchAll(
          /class='comment_title'>(.*?)<\/div>\s*<div class='comment_comment'>(.*?)<\/div>\s*<span class='comment_created' data-d_string='(.*?)'/gs
        )];

        for (const match of matches) {
          const nickname = match[1].trim();
          const body = match[2].trim();
          const date = match[3].trim();
          if (!body) continue;

          commentsData.push({ nickname, body, date });

          if (!dryRun) {
            // Find mapped contact for this commenter
            const contactUuid = nickname && user_map?.[nickname];
            let contactId = null;
            if (contactUuid) {
              // Same as for loves above
              const contact = await findContact(req, contactUuid);
              if (contact) contactId = contact.id;
            }

            // Mapped people get the plain text, unmapped keep the [nickname] prefix
            const added = await importComment(ctx, Number(post_id), { body, contactId, nickname, createdAt: date || null });
            if (added) comments++;
          }
        }
      }
    } catch {}

    if (dryRun) {
      res.json({ loves, loves_data: lovesData, comments_data: commentsData });
    } else {
      // Mark as synced (handles both mg:123 and mg:123:synced)
      await markImportSynced(ctx, String(moment_id));
      res.json({ loves, comments });
    }
  } catch (err) {
    next(err);
  }
});

export default router;
