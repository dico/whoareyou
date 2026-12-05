import { Router } from 'express';
import { db } from '../db.js';
import { loadGroupTree, descendantIds } from '../utils/group-tree.js';
import { AppError } from '../utils/errors.js';
import { decodeHtmlEntities } from '../utils/html-entities.js';
import { getLinkedContactId } from '../utils/tenant.js';
import { filterSensitivePosts } from '../utils/sensitive.js';
import { filterVisiblePosts, loadVisiblePost } from '../utils/visibility.js';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { CommentInput, PostInput, PostPatch } from '../contracts.ts';
import {
  addComment, createPost, deletePost, emptyPostBin, purgePost, removeComment, restorePost, setAuthor,
  setImportedAuthor, toggleReaction, updatePost,
} from '../domain/posts/service.ts';
import { listPostBin } from '../domain/posts/queries.ts';

const router = Router();

// Group filter: the group itself, plus its subgroups when ?subgroups=1
async function groupScopeIds(req, companyRow) {
  if (req.query.subgroups !== '1') return [companyRow.id];
  return descendantIds(await loadGroupTree(req.tenantId), companyRow.id);
}

// { id → { uuid, name } } for the circles referenced by circle-visibility posts.
async function circleInfoMap(posts) {
  const ids = [...new Set(posts.filter(p => p.visibility === 'circle' && p.circle_id).map(p => p.circle_id))];
  const map = new Map();
  if (ids.length) {
    const rows = await db('visibility_circles').whereIn('id', ids).select('id', 'uuid', 'name');
    for (const r of rows) map.set(r.id, { uuid: r.uuid, name: r.name });
  }
  return map;
}

// Enriches a list of post rows with tagged contacts, media, authors, reactions,
// comments counts, link previews and the subject contact/company. Shared by
// `/` and `/memories` so the response shape stays consistent.
async function assemblePosts(req, posts) {
  const profileContactIds = posts.map((p) => p.contact_id).filter(Boolean);
  const postIds = posts.map((p) => p.id);

  const [taggedContacts, media, profileContacts, commentCounts, reactions, linkPreviews] = postIds.length ? await Promise.all([
    db('post_contacts')
      .join('contacts', 'post_contacts.contact_id', 'contacts.id')
      .whereIn('post_contacts.post_id', postIds)
      .select(
        'post_contacts.post_id',
        'contacts.uuid', 'contacts.first_name', 'contacts.last_name'
      )
      .select(db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`)),
    db('post_media')
      .whereIn('post_id', postIds)
      .select('id', 'post_id', 'file_path', 'medium_path', 'thumbnail_path', 'file_type', 'original_name', 'file_size')
      .orderBy('sort_order'),
    profileContactIds.length
      ? db('contacts')
          .whereIn('contacts.id', profileContactIds)
          .select(
            'contacts.id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name', 'contacts.is_sensitive',
            db.raw(`(
              SELECT cp.thumbnail_path FROM contact_photos cp
              WHERE cp.contact_id = contacts.id AND cp.is_primary = true
              LIMIT 1
            ) as avatar`)
          )
          .then((rows) => {
            const map = new Map();
            for (const r of rows) map.set(r.id, r);
            return map;
          })
      : Promise.resolve(new Map()),
    db('post_comments')
      .whereIn('post_id', postIds)
      .groupBy('post_id')
      .select('post_id', db.raw('count(*) as count')),
    db('post_reactions')
      .whereIn('post_reactions.post_id', postIds)
      .leftJoin('users', 'post_reactions.user_id', 'users.id')
      .leftJoin('contacts as rc', 'post_reactions.contact_id', 'rc.id')
      .leftJoin('portal_guests', 'post_reactions.portal_guest_id', 'portal_guests.id')
      .select('post_reactions.post_id', 'post_reactions.emoji',
        'post_reactions.user_id', 'post_reactions.contact_id',
        'users.first_name as user_first', 'users.last_name as user_last',
        'users.linked_contact_id as user_linked_contact_id',
        'rc.first_name as contact_first', 'rc.last_name as contact_last',
        'rc.uuid as contact_uuid',
        'portal_guests.display_name as guest_name'),
    db('post_link_previews')
      .whereIn('post_id', postIds)
      .select('post_id', 'url', 'title', 'description', 'image_url', 'site_name'),
  ]) : [[], [], new Map(), [], [], []];

  const contactsByPost = {};
  for (const tc of taggedContacts) {
    if (!contactsByPost[tc.post_id]) contactsByPost[tc.post_id] = [];
    contactsByPost[tc.post_id].push({
      uuid: tc.uuid,
      first_name: tc.first_name,
      last_name: tc.last_name,
      avatar: tc.avatar || null,
    });
  }

  const mediaByPost = {};
  for (const m of media) {
    if (!mediaByPost[m.post_id]) mediaByPost[m.post_id] = [];
    mediaByPost[m.post_id].push({
      id: m.id,
      file_path: m.file_path,
      medium_path: m.medium_path || null,
      thumbnail_path: m.thumbnail_path,
      file_type: m.file_type,
      original_name: m.original_name,
      file_size: m.file_size,
    });
  }

  const linkPreviewByPost = {};
  for (const lp of linkPreviews) {
    if (!linkPreviewByPost[lp.post_id]) {
      linkPreviewByPost[lp.post_id] = { url: lp.url, title: lp.title, description: lp.description, image_url: lp.image_url, site_name: lp.site_name };
    }
  }

  // Author resolution via author_contact_id (single source of truth)
  const authorContactIds = [...new Set(posts.map(p => p.author_contact_id).filter(Boolean))];
  const postAuthorMap = new Map();
  if (authorContactIds.length) {
    const authors = await db('contacts').whereIn('contacts.id', authorContactIds)
      .select('contacts.id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name');
    const authorAvatars = new Map();
    const photos = await db('contact_photos').whereIn('contact_id', authorContactIds)
      .where({ is_primary: true }).select('contact_id', 'thumbnail_path');
    for (const p of photos) authorAvatars.set(p.contact_id, p.thumbnail_path);
    for (const a of authors) {
      postAuthorMap.set(a.id, {
        name: `${a.first_name} ${a.last_name || ''}`.trim(),
        contact_uuid: a.uuid,
        avatar: authorAvatars.get(a.id) || null,
      });
    }
  }

  const commentCountByPost = {};
  for (const c of commentCounts) commentCountByPost[c.post_id] = c.count;

  const userLinkedContactId = await getLinkedContactId(req.user.id, req.tenantId);

  const userLinkedIds = [...new Set(reactions.map(r => r.user_linked_contact_id).filter(Boolean))];
  const linkedContactMap = new Map();
  if (userLinkedIds.length) {
    const contacts = await db('contacts').whereIn('id', userLinkedIds).select('id', 'first_name');
    for (const c of contacts) linkedContactMap.set(c.id, c);
  }

  const reactionsByPost = {};
  for (const r of reactions) {
    if (!reactionsByPost[r.post_id]) reactionsByPost[r.post_id] = { count: 0, reacted: false, names: [] };
    reactionsByPost[r.post_id].count++;
    if (r.user_id === req.user.id || (userLinkedContactId && r.contact_id === userLinkedContactId)) {
      reactionsByPost[r.post_id].reacted = true;
    }
    if (reactionsByPost[r.post_id].names.length < 3) {
      const linked = linkedContactMap.get(r.user_linked_contact_id);
      const firstName = r.contact_first || r.guest_name || linked?.first_name || r.user_first;
      if (firstName) reactionsByPost[r.post_id].names.push(firstName);
    }
  }

  const circleMap = await circleInfoMap(posts);

  const companyIds = [...new Set(posts.map(p => p.company_id).filter(Boolean))];
  const companyMap = new Map();
  if (companyIds.length) {
    const companies = await db('companies').whereIn('id', companyIds)
      .select('id', 'uuid', 'name', 'type', 'logo_path');
    for (const c of companies) companyMap.set(c.id, c);
  }

  return posts.map((p) => {
    const profileContact = p.contact_id ? profileContacts.get(p.contact_id) : null;
    const companyInfo = p.company_id ? companyMap.get(p.company_id) : null;
    return {
      uuid: p.uuid,
      body: p.body,
      post_date: p.post_date,
      visibility: p.visibility,
      circle: p.visibility === 'circle' ? circleMap.get(p.circle_id) || null : null,
      is_sensitive: !!p.is_sensitive,
      created_at: p.created_at,
      about: profileContact ? {
        uuid: profileContact.uuid,
        first_name: profileContact.first_name,
        last_name: profileContact.last_name,
        avatar: profileContact.avatar || null,
        is_sensitive: !!profileContact.is_sensitive,
      } : null,
      company: companyInfo ? {
        uuid: companyInfo.uuid,
        name: companyInfo.name,
        type: companyInfo.type,
        logo_path: companyInfo.logo_path,
      } : null,
      contacts: contactsByPost[p.id] || [],
      media: mediaByPost[p.id] || [],
      link_preview: linkPreviewByPost[p.id] || null,
      comment_count: commentCountByPost[p.id] || 0,
      reaction_count: reactionsByPost[p.id]?.count || 0,
      reaction_names: reactionsByPost[p.id]?.names || [],
      reacted: reactionsByPost[p.id]?.reacted || false,
      posted_by: p.author_contact_id ? postAuthorMap.get(p.author_contact_id) || null : null,
    };
  });
}

// GET /api/posts — global timeline
router.get('/', async (req, res, next) => {
  try {
    const { contact, company, page, limit: rawLimit } = req.query;
    // NOTE: hard cap lifted to 500 as a stopgap so the growing-limit
    // "load more" pattern in post-list.js keeps working on contacts with
    // hundreds of posts. Proper fix is cursor-based pagination — tracked
    // in docs/todo.md under "Performance: scale for 5000+ posts".
    const limit = Math.min(parseInt(rawLimit) || 20, 500);
    const offset = ((parseInt(page) || 1) - 1) * limit;

    let query = db('posts')
      .where('posts.tenant_id', req.tenantId)
      .whereNull('posts.deleted_at')
      .modify(filterVisiblePosts(req))
      .modify(filterSensitivePosts(req));

    // Filter by company/group
    if (company) {
      const companyRow = await db('companies').where({ uuid: company, tenant_id: req.tenantId }).first();
      if (companyRow) {
        query = query.whereIn('posts.company_id', await groupScopeIds(req, companyRow));
      }
    }

    // Filter by tagged contact OR profile post for contact
    if (contact) {
      const contactRow = await db('contacts').where({ uuid: contact, tenant_id: req.tenantId }).first();
      if (contactRow) {
        query = query.where(function () {
          this.where('posts.contact_id', contactRow.id)
            .orWhereIn('posts.id',
              db('post_contacts').where('contact_id', contactRow.id).select('post_id')
            );
        });
      }
    }

    const [{ count }] = await query.clone().countDistinct('posts.id as count');

    const posts = await query.clone()
      .select(
        'posts.id', 'posts.uuid', 'posts.body', 'posts.post_date',
        'posts.contact_id', 'posts.company_id', 'posts.created_at', 'posts.updated_at',
        'posts.visibility', 'posts.circle_id', 'posts.is_sensitive', 'posts.portal_guest_id', 'posts.created_by', 'posts.author_contact_id'
      )
      .groupBy('posts.id')
      .orderBy('posts.post_date', 'desc')
      .limit(limit)
      .offset(offset);

    const result = await assemblePosts(req, posts);

    // Fetch life events for this contact (if filtering by contact)
    let lifeEvents = [];
    const contactForEvents = contact ? await db('contacts').where({ uuid: contact, tenant_id: req.tenantId }).first() : null;
    if (contactForEvents) {
      const events = await db('life_events')
        .join('life_event_types', 'life_events.event_type_id', 'life_event_types.id')
        .join('contacts', 'life_events.contact_id', 'contacts.id')
        .where('life_events.tenant_id', req.tenantId)
        .where(function () {
          this.where('life_events.contact_id', contactForEvents.id)
            .orWhereIn('life_events.id',
              db('life_event_contacts').where('contact_id', contactForEvents.id).select('life_event_id')
            );
        })
        .select(
          'life_events.uuid', 'life_events.event_date', 'life_events.description',
          'life_event_types.name as event_type', 'life_event_types.icon', 'life_event_types.color',
          'contacts.uuid as contact_uuid', 'contacts.first_name', 'contacts.last_name'
        )
        .orderBy('life_events.event_date', 'desc');

      // Fetch linked contacts for life events
      const eventRows = await db('life_events')
        .whereIn('uuid', events.map(e => e.uuid))
        .select('id', 'uuid');
      const uuidToId = new Map(eventRows.map(r => [r.uuid, r.id]));
      const idToUuid = new Map(eventRows.map(r => [r.id, r.uuid]));

      const linkedByUuid = {};
      const allIds = [...uuidToId.values()];
      if (allIds.length) {
        const linked = await db('life_event_contacts')
          .join('contacts', 'life_event_contacts.contact_id', 'contacts.id')
          .whereIn('life_event_contacts.life_event_id', allIds)
          .select(
            'life_event_contacts.life_event_id',
            'contacts.uuid', 'contacts.first_name', 'contacts.last_name'
          )
          .select(db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`));

        for (const lc of linked) {
          const eventUuid = idToUuid.get(lc.life_event_id);
          if (!linkedByUuid[eventUuid]) linkedByUuid[eventUuid] = [];
          linkedByUuid[eventUuid].push({
            uuid: lc.uuid, first_name: lc.first_name, last_name: lc.last_name, avatar: lc.avatar || null,
          });
        }
      }

      lifeEvents = events.map(e => ({
        type: 'life_event',
        uuid: e.uuid,
        event_type: e.event_type,
        icon: e.icon,
        color: e.color,
        post_date: e.event_date,
        description: e.description,
        contact_uuid: e.contact_uuid,
        first_name: e.first_name,
        last_name: e.last_name,
        linked_contacts: linkedByUuid[e.uuid] || [],
      }));
    }

    // Merge posts and life events, sorted by date
    const merged = [...result.map(p => ({ ...p, type: 'post' })), ...lifeEvents]
      .sort((a, b) => new Date(b.post_date) - new Date(a.post_date));

    res.json({
      posts: merged,
      pagination: {
        total: count,
        page: Math.floor(offset / limit) + 1,
        limit,
        pages: Math.ceil(count / limit),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/posts/memories — posts from this day in previous years
router.get('/memories', async (req, res, next) => {
  try {
    const now = new Date();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const currentYear = now.getFullYear();

    const posts = await db('posts')
      .where('posts.tenant_id', req.tenantId)
      .whereNull('posts.deleted_at')
      .modify(filterVisiblePosts(req))
      .modify(filterSensitivePosts(req))
      .whereRaw('MONTH(posts.post_date) = ?', [month])
      .whereRaw('DAY(posts.post_date) = ?', [day])
      .whereRaw('YEAR(posts.post_date) < ?', [currentYear])
      .select(
        'posts.id', 'posts.uuid', 'posts.body', 'posts.post_date',
        'posts.contact_id', 'posts.company_id', 'posts.created_at', 'posts.updated_at',
        'posts.visibility', 'posts.circle_id', 'posts.is_sensitive', 'posts.portal_guest_id', 'posts.created_by', 'posts.author_contact_id'
      )
      .orderBy('posts.post_date', 'desc');

    const assembled = await assemblePosts(req, posts);

    // Annotate each post with yearsAgo so the frontend can render "for N år siden"
    const withYearsAgo = assembled.map((p) => ({
      ...p,
      years_ago: currentYear - new Date(p.post_date).getFullYear(),
    }));

    res.json({
      posts: withYearsAgo,
      pagination: { total: withYearsAgo.length, page: 1, limit: withYearsAgo.length, pages: 1 },
      today: { month, day },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/posts/geo — photos with GPS coordinates for map
router.get('/geo', async (req, res, next) => {
  try {
    const photos = await db('post_media')
      .join('posts', 'post_media.post_id', 'posts.id')
      .where({ 'posts.tenant_id': req.tenantId })
      .whereNull('posts.deleted_at')
      .whereNotNull('post_media.latitude')
      .whereNotNull('post_media.longitude')
      .where('post_media.file_type', 'like', 'image/%')
      .modify(filterVisiblePosts(req))
      .modify(filterSensitivePosts(req))
      .select(
        'post_media.thumbnail_path', 'post_media.file_path',
        'post_media.latitude', 'post_media.longitude', 'post_media.taken_at',
        'post_media.original_name',
        'posts.uuid as post_uuid', 'posts.body as post_body', 'posts.contact_id'
      )
      .orderBy('post_media.taken_at', 'desc');

    // Resolve contact names for posts
    const contactIds = [...new Set(photos.map(p => p.contact_id).filter(Boolean))];
    const contactMap = new Map();
    if (contactIds.length) {
      const contacts = await db('contacts').where({ tenant_id: req.tenantId }).whereIn('id', contactIds).select('id', 'uuid', 'first_name', 'last_name');
      for (const c of contacts) contactMap.set(c.id, c);
    }

    res.json({
      photos: photos.map(p => {
        const contact = p.contact_id ? contactMap.get(p.contact_id) : null;
        return {
          thumbnail_path: p.thumbnail_path,
          file_path: p.file_path,
          latitude: p.latitude,
          longitude: p.longitude,
          taken_at: p.taken_at,
          original_name: p.original_name,
          post_uuid: p.post_uuid,
          post_body: p.post_body,
          contact: contact ? { uuid: contact.uuid, first_name: contact.first_name, last_name: contact.last_name } : null,
        };
      }),
    });
  } catch (err) { next(err); }
});

// GET /api/posts/trash — list soft-deleted posts (domain/posts/queries.ts)
router.get('/trash', async (req, res, next) => {
  try {
    res.json(await listPostBin(ctxFromRequest(req)));
  } catch (err) { next(err); }
});

// DELETE /api/posts/trash — permanently delete every post in the bin the caller may see
router.delete('/trash', async (req, res, next) => {
  try {
    const count = await emptyPostBin(ctxFromRequest(req));
    res.json({ message: `${count} posts permanently deleted` });
  } catch (err) { next(err); }
});

// POST /api/posts/restore/:uuid — restore soft-deleted post
router.post('/restore/:uuid', async (req, res, next) => {
  try {
    await restorePost(ctxFromRequest(req), req.params.uuid);
    res.json({ message: 'Post restored' });
  } catch (err) { next(err); }
});

// DELETE /api/posts/permanent/:uuid — permanently delete post and files
router.delete('/permanent/:uuid', async (req, res, next) => {
  try {
    await purgePost(ctxFromRequest(req), req.params.uuid);
    res.json({ message: 'Post permanently deleted' });
  } catch (err) { next(err); }
});

// GET /api/posts/gallery — all images for a contact or company (for photo gallery)
router.get('/gallery', async (req, res, next) => {
  try {
    const { contact, company } = req.query;
    if (!contact && !company) throw new AppError('Contact or company UUID required', 400);

    let query = db('posts')
      .where('posts.tenant_id', req.tenantId)
      .whereNull('posts.deleted_at')
      .modify(filterVisiblePosts(req))
      .modify(filterSensitivePosts(req));

    if (contact) {
      const contactRow = await db('contacts').where({ uuid: contact, tenant_id: req.tenantId }).first();
      if (!contactRow) throw new AppError('Contact not found', 404);
      query = query.where(function () {
        this.where('posts.contact_id', contactRow.id)
          .orWhereIn('posts.id', db('post_contacts').where('contact_id', contactRow.id).select('post_id'));
      });
    }

    if (company) {
      const companyRow = await db('companies').where({ uuid: company, tenant_id: req.tenantId }).first();
      if (!companyRow) throw new AppError('Company not found', 404);
      query = query.whereIn('posts.company_id', await groupScopeIds(req, companyRow));
    }

    const postIds = await query.select('posts.id');

    // Get all images from those posts
    const media = await db('post_media')
      .whereIn('post_id', postIds.map(p => p.id))
      .where('file_type', 'like', 'image/%')
      .join('posts', 'post_media.post_id', 'posts.id')
      .select(
        'post_media.file_path', 'post_media.thumbnail_path',
        'posts.uuid as post_uuid', 'posts.body as post_body', 'posts.post_date',
      )
      .select(db.raw('(SELECT COUNT(*) FROM post_reactions WHERE post_reactions.post_id = posts.id) as reaction_count'))
      .select(db.raw('(SELECT COUNT(*) FROM post_comments WHERE post_comments.post_id = posts.id) as comment_count'))
      .orderBy('posts.post_date', 'desc')
      .orderBy('post_media.sort_order');

    res.json({ images: media });
  } catch (err) {
    next(err);
  }
});

// GET /api/posts/link-preview — scrape URL metadata
router.get('/link-preview', async (req, res, next) => {
  try {
    const { url } = req.query;
    if (!url) throw new AppError('URL is required', 400);

    // SSRF protection: only allow public http(s) URLs
    let urlObj;
    try { urlObj = new URL(url); } catch { throw new AppError('Invalid URL', 400); }
    if (!['http:', 'https:'].includes(urlObj.protocol)) throw new AppError('Invalid URL scheme', 400);
    const hostname = urlObj.hostname.toLowerCase();
    const blockedHosts = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '169.254.169.254', 'metadata.google.internal'];
    if (blockedHosts.includes(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')
      || /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(hostname)) {
      throw new AppError('URL not allowed', 400);
    }

    const result = { url, title: '', description: '', image_url: '', site_name: '' };
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      });
      clearTimeout(timeout);
      const html = await response.text();

      // Bot-blocked detection
      const blocked = /security checkpoint|access denied|captcha|just a moment|cloudflare|verify you are human/i;
      if (blocked.test(html.slice(0, 2000))) {
        return res.json(result);
      }

      const meta = (prop) => decodeHtmlEntities(
        html.match(new RegExp(`<meta[^>]*property=["']${prop}["'][^>]*content=["']([^"']+)["']`, 'i'))?.[1]
        || html.match(new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*property=["']${prop}["']`, 'i'))?.[1]);
      const metaName = (name) => decodeHtmlEntities(
        html.match(new RegExp(`<meta[^>]*name=["']${name}["'][^>]*content=["']([^"']+)["']`, 'i'))?.[1]);

      result.title = (meta('og:title') || decodeHtmlEntities(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]) || '').replace(/\s+/g, ' ').trim();
      result.description = (meta('og:description') || metaName('description') || '').replace(/\s+/g, ' ').trim();
      result.site_name = (meta('og:site_name') || new URL(url).hostname.replace(/^www\./, '')) || '';
      const ogImage = meta('og:image');
      if (ogImage && !/apple-touch-icon|favicon|logo/i.test(ogImage)) {
        result.image_url = ogImage.startsWith('/') ? new URL(ogImage, url).href : ogImage;
      }
    } catch { /* scrape failed — return empty */ }

    res.json(result);
  } catch (err) { next(err); }
});

// GET /api/posts/mg-imported — list MomentGarden-imported posts for author reassignment
router.get('/mg-imported', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin' && !req.user.isSystemAdmin) {
      throw new AppError('Admin required', 403);
    }
    const contactUuid = req.query.contact_uuid;

    let query = db('posts')
      .where('posts.tenant_id', req.tenantId)
      .whereNull('posts.deleted_at')
      .whereExists(
        db('post_media')
          .whereRaw('post_media.post_id = posts.id')
          .whereRaw("post_media.external_id LIKE 'mg:%'"),
      );

    if (contactUuid) {
      const contact = await db('contacts').where({ uuid: contactUuid, tenant_id: req.tenantId }).first();
      if (contact) query = query.where('posts.contact_id', contact.id);
    }

    const posts = await query
      .select('posts.id', 'posts.uuid', 'posts.body', 'posts.post_date',
        'posts.created_by', 'posts.portal_guest_id', 'posts.contact_id', 'posts.author_contact_id')
      .orderBy('posts.post_date', 'desc');

    const postIds = posts.map(p => p.id);

    // Thumbnails (first image per post)
    const thumbs = postIds.length ? await db('post_media')
      .whereIn('post_id', postIds)
      .where('file_type', 'like', 'image/%')
      .orderBy('sort_order')
      .select('post_id', 'thumbnail_path') : [];
    const thumbByPost = new Map();
    for (const t of thumbs) {
      if (!thumbByPost.has(t.post_id)) thumbByPost.set(t.post_id, t.thumbnail_path);
    }

    // About-contact names
    const contactIds = [...new Set(posts.map(p => p.contact_id).filter(Boolean))];
    const contactMap = new Map();
    if (contactIds.length) {
      const contacts = await db('contacts').whereIn('id', contactIds)
        .where({ tenant_id: req.tenantId }).select('id', 'first_name');
      for (const c of contacts) contactMap.set(c.id, c.first_name);
    }

    // Current author info via author_contact_id (name + uuid + avatar)
    const authorCids = [...new Set(posts.map(p => p.author_contact_id).filter(Boolean))];
    const authorMap = new Map();
    if (authorCids.length) {
      const authors = await db('contacts').whereIn('contacts.id', authorCids)
        .leftJoin('contact_photos', function () {
          this.on('contact_photos.contact_id', 'contacts.id').andOn('contact_photos.is_primary', db.raw('1'));
        })
        .where('contacts.tenant_id', req.tenantId)
        .select('contacts.id', 'contacts.first_name', 'contacts.uuid',
          'contact_photos.thumbnail_path as avatar');
      for (const a of authors) authorMap.set(a.id, { name: a.first_name, uuid: a.uuid, avatar: a.avatar || null });
    }

    // Tenant members + portal guests for the quick-select
    const members = await db('tenant_members')
      .join('users', 'tenant_members.user_id', 'users.id')
      .join('contacts', 'tenant_members.linked_contact_id', 'contacts.id')
      .leftJoin('contact_photos', function () {
        this.on('contact_photos.contact_id', 'contacts.id').andOn('contact_photos.is_primary', db.raw('1'));
      })
      .where('tenant_members.tenant_id', req.tenantId)
      .whereNotNull('tenant_members.linked_contact_id')
      .select('users.id as user_id', 'contacts.id as linked_contact_id',
        'contacts.first_name', 'contacts.uuid as contact_uuid',
        'contact_photos.thumbnail_path as avatar');

    const guests = await db('portal_guests')
      .leftJoin('contacts as gc', 'portal_guests.linked_contact_id', 'gc.id')
      .leftJoin('contact_photos as gcp', function () {
        this.on('gcp.contact_id', 'gc.id').andOn('gcp.is_primary', db.raw('1'));
      })
      .where({ 'portal_guests.tenant_id': req.tenantId, 'portal_guests.is_active': true })
      .select('portal_guests.id', 'portal_guests.display_name', 'portal_guests.linked_contact_id',
        'gc.first_name as contact_name', 'gc.uuid as contact_uuid', 'gcp.thumbnail_path as avatar');

    res.json({
      posts: posts.map(p => ({
        uuid: p.uuid,
        body: p.body?.slice(0, 100) || '',
        post_date: p.post_date,
        thumbnail: thumbByPost.get(p.id) || null,
        contact_name: contactMap.get(p.contact_id) || null,
        author: authorMap.get(p.author_contact_id) || null,
        author_contact_id: p.author_contact_id,
      })),
      members: members.map(m => ({ contact_uuid: m.contact_uuid, name: m.first_name, avatar: m.avatar })),
      guests: guests.map(g => ({
        contact_uuid: g.contact_uuid || null,
        name: g.contact_name || g.display_name,
        avatar: g.avatar || null,
      })),
    });
  } catch (err) { next(err); }
});

// PUT /api/posts/:uuid/author — reassign post author (admin only)
router.put('/:uuid/author', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin' && !req.user.isSystemAdmin) {
      throw new AppError('Admin required', 403);
    }
    const { user_id, guest_id, contact_uuid } = req.body;
    await setAuthor(ctxFromRequest(req), req.params.uuid, { user_id, guest_id, contact_uuid });
    res.json({ message: 'Author updated' });
  } catch (err) { next(err); }
});

// PUT /api/posts/mg-bulk-author — bulk reassign author on MG-imported posts (admin only)
router.put('/mg-bulk-author', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin' && !req.user.isSystemAdmin) {
      throw new AppError('Admin required', 403);
    }
    const { contact_uuid, about_contact_uuid } = req.body;
    if (!contact_uuid) throw new AppError('contact_uuid required', 400);
    const updated = await setImportedAuthor(ctxFromRequest(req), { contact_uuid, about_contact_uuid });
    res.json({ updated });
  } catch (err) { next(err); }
});

// POST /api/posts — create post. Who is notified is decided by the
// notifications subscriber (events/subscribers/notifications.ts).
router.post('/', async (req, res, next) => {
  try {
    const post = await createPost(ctxFromRequest(req), parse(PostInput, req.body));
    const created = await getPostWithDetails(post.id, req.tenantId);
    res.status(201).json({ post: created });
  } catch (err) {
    next(err);
  }
});

// PUT /api/posts/:uuid — update post
router.put('/:uuid', async (req, res, next) => {
  try {
    const post = await updatePost(ctxFromRequest(req), req.params.uuid, parse(PostPatch, req.body));
    const updated = await getPostWithDetails(post.id, req.tenantId);
    res.json({ post: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/posts/:uuid — soft delete
router.delete('/:uuid', async (req, res, next) => {
  try {
    await deletePost(ctxFromRequest(req), req.params.uuid);
    res.json({ message: 'Post deleted' });
  } catch (err) {
    next(err);
  }
});

// Helper: fetch a single post with contacts and media
async function getPostWithDetails(postId, tenantId) {
  const post = await db('posts').where({ id: postId, tenant_id: tenantId }).first();

  const [contacts, media, linkPreview] = await Promise.all([
    db('post_contacts')
      .join('contacts', 'post_contacts.contact_id', 'contacts.id')
      .where('post_contacts.post_id', postId)
      .select('contacts.uuid', 'contacts.first_name', 'contacts.last_name'),
    db('post_media')
      .where('post_id', postId)
      .select('file_path', 'thumbnail_path', 'file_type', 'original_name', 'file_size')
      .orderBy('sort_order'),
    db('post_link_previews').where({ post_id: postId }).first(),
  ]);

  // Get "about" contact
  let about = null;
  if (post.contact_id) {
    about = await db('contacts')
      .where({ id: post.contact_id, tenant_id: tenantId })
      .select('uuid', 'first_name', 'last_name')
      .first();
  }

  // Get author via author_contact_id (same shape as assemblePosts → posted_by)
  let posted_by = null;
  if (post.author_contact_id) {
    const author = await db('contacts')
      .where({ id: post.author_contact_id, tenant_id: tenantId })
      .select('uuid', 'first_name', 'last_name')
      .first();
    if (author) {
      const photo = await db('contact_photos')
        .where({ contact_id: post.author_contact_id, is_primary: true })
        .select('thumbnail_path').first();
      posted_by = {
        name: `${author.first_name} ${author.last_name || ''}`.trim(),
        contact_uuid: author.uuid,
        avatar: photo?.thumbnail_path || null,
      };
    }
  }

  const circle = (await circleInfoMap([post])).get(post.circle_id) || null;

  return {
    uuid: post.uuid,
    body: post.body,
    post_date: post.post_date,
    visibility: post.visibility,
    circle: post.visibility === 'circle' ? circle : null,
    is_sensitive: !!post.is_sensitive,
    created_at: post.created_at,
    about,
    contacts,
    media,
    posted_by,
    link_preview: linkPreview ? { url: linkPreview.url, title: linkPreview.title, description: linkPreview.description, image_url: linkPreview.image_url, site_name: linkPreview.site_name } : null,
  };
}

// ── Comments ──

// GET /api/posts/:uuid/comments
router.get('/:uuid/comments', async (req, res, next) => {
  try {
    const post = await loadVisiblePost(req, req.params.uuid, { sensitive: true });

    const comments = await db('post_comments')
      .leftJoin('users', 'post_comments.user_id', 'users.id')
      .leftJoin('contacts as cc', 'post_comments.contact_id', 'cc.id')
      .leftJoin('portal_guests', 'post_comments.portal_guest_id', 'portal_guests.id')
      .where({ 'post_comments.post_id': post.id })
      .select(
        'post_comments.id', 'post_comments.body', 'post_comments.created_at',
        'post_comments.user_id', 'post_comments.contact_id', 'post_comments.portal_guest_id',
        'users.uuid as user_uuid', 'users.first_name', 'users.last_name',
        'users.linked_contact_id',
        'cc.first_name as contact_first', 'cc.last_name as contact_last',
        'cc.id as contact_id_resolved', 'cc.uuid as contact_uuid',
        'portal_guests.display_name as guest_name', 'portal_guests.linked_contact_id as guest_linked_contact_id'
      )
      .orderBy('post_comments.created_at', 'asc');

    // Get avatars — from linked contacts (users), direct contacts, or portal guest linked contacts
    const contactIdsForAvatar = comments.map(c => c.contact_id_resolved || c.linked_contact_id || c.guest_linked_contact_id).filter(Boolean);
    const linkedIds = [...new Set(contactIdsForAvatar)];
    const avatarMap = new Map();
    if (linkedIds.length) {
      const photos = await db('contact_photos').whereIn('contact_id', linkedIds).where({ is_primary: true }).select('contact_id', 'thumbnail_path');
      for (const p of photos) avatarMap.set(p.contact_id, p.thumbnail_path);
    }

    // Also get contact info for portal guests and users with linked_contact_id
    const linkedContactIds = comments.map(c => c.guest_linked_contact_id || c.linked_contact_id).filter(Boolean);
    const linkedContactMap = new Map();
    if (linkedContactIds.length) {
      const contacts = await db('contacts').whereIn('id', [...new Set(linkedContactIds)]).select('id', 'uuid', 'first_name', 'last_name');
      for (const c of contacts) linkedContactMap.set(c.id, c);
    }

    res.json({
      comments: comments.map(c => {
        // Prioritize: direct contact > guest/user linked contact > portal guest display name > user
        const linkedContact = linkedContactMap.get(c.guest_linked_contact_id) || linkedContactMap.get(c.linked_contact_id);
        const avatarContactId = c.contact_id_resolved || c.linked_contact_id || c.guest_linked_contact_id;
        const firstName = c.contact_first || linkedContact?.first_name || c.first_name || c.guest_name || '?';
        const contactUuid = c.contact_uuid || linkedContact?.uuid || null;
        return {
          id: c.id,
          body: c.body,
          created_at: c.created_at,
          user: {
            first_name: firstName,
            avatar: avatarMap.get(avatarContactId) || null,
          },
          contact_uuid: contactUuid,
          is_own: c.user_id === req.user.id,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/posts/:uuid/comments
router.post('/:uuid/comments', async (req, res, next) => {
  try {
    // Only on a post the user can see (the service checks), never by a known UUID alone.
    const { body } = parse(CommentInput, req.body);
    const { id, contactId } = await addComment(ctxFromRequest(req), req.params.uuid, body);

    const comment = await db('post_comments')
      .join('users', 'post_comments.user_id', 'users.id')
      .where('post_comments.id', id)
      .select(
        'post_comments.id', 'post_comments.body', 'post_comments.created_at',
        'users.first_name', 'users.linked_contact_id'
      )
      .first();

    // Resolve contact UUID for linking
    let commentContactUuid = null;
    if (contactId) {
      const c = await db('contacts').where({ id: contactId }).select('uuid').first();
      commentContactUuid = c?.uuid || null;
    } else if (comment.linked_contact_id) {
      const c = await db('contacts').where({ id: comment.linked_contact_id }).select('uuid').first();
      commentContactUuid = c?.uuid || null;
    }

    // Get avatar
    const avatarId = contactId || comment.linked_contact_id;
    let avatar = null;
    if (avatarId) {
      const photo = await db('contact_photos').where({ contact_id: avatarId, is_primary: true }).select('thumbnail_path').first();
      avatar = photo?.thumbnail_path || null;
    }

    res.status(201).json({
      comment: {
        id: comment.id,
        body: comment.body,
        created_at: comment.created_at,
        user: { first_name: comment.first_name, avatar },
        contact_uuid: commentContactUuid,
        is_own: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/posts/:uuid/comments/:id
router.delete('/:uuid/comments/:commentId', async (req, res, next) => {
  try {
    await removeComment(ctxFromRequest(req), req.params.uuid, Number(req.params.commentId));

    res.json({ message: 'Comment deleted' });
  } catch (err) {
    next(err);
  }
});

// ── Reactions ──

// GET /api/posts/:uuid/reactions — full reaction people list (on demand for popup)
router.get('/:uuid/reactions', async (req, res, next) => {
  try {
    const post = await loadVisiblePost(req, req.params.uuid, { sensitive: true });

    const reactions = await db('post_reactions')
      .where({ 'post_reactions.post_id': post.id })
      .leftJoin('contacts as rc', 'post_reactions.contact_id', 'rc.id')
      .leftJoin('users', 'post_reactions.user_id', 'users.id')
      .leftJoin('portal_guests', 'post_reactions.portal_guest_id', 'portal_guests.id')
      .select('post_reactions.contact_id', 'post_reactions.user_id',
        'rc.uuid as contact_uuid', 'rc.first_name as contact_first', 'rc.last_name as contact_last',
        'users.first_name as user_first', 'users.last_name as user_last', 'users.linked_contact_id as user_linked_contact_id',
        'portal_guests.display_name as guest_name');

    // Resolve linked contacts + avatars
    const linkedIds = [...new Set(reactions.map(r => r.user_linked_contact_id).filter(Boolean))];
    const linkedMap = new Map();
    if (linkedIds.length) {
      const contacts = await db('contacts').whereIn('id', linkedIds).select('id', 'uuid', 'first_name', 'last_name');
      for (const c of contacts) linkedMap.set(c.id, c);
    }

    const allContactIds = [...new Set([...reactions.map(r => r.contact_id), ...linkedIds].filter(Boolean))];
    const avatarMap = new Map();
    if (allContactIds.length) {
      const photos = await db('contact_photos').whereIn('contact_id', allContactIds).where({ is_primary: true }).select('contact_id', 'thumbnail_path');
      for (const p of photos) avatarMap.set(p.contact_id, p.thumbnail_path);
    }

    const people = reactions.map(r => {
      const linked = linkedMap.get(r.user_linked_contact_id);
      const name = r.contact_first ? `${r.contact_first} ${r.contact_last || ''}`.trim()
        : linked ? `${linked.first_name} ${linked.last_name || ''}`.trim()
        : r.guest_name || `${r.user_first || ''} ${r.user_last || ''}`.trim();
      const contactUuid = r.contact_uuid || linked?.uuid || null;
      const avatarId = r.contact_id || r.user_linked_contact_id;
      return { name, contact_uuid: contactUuid, avatar: avatarMap.get(avatarId) || null };
    });

    res.json({ people });
  } catch (err) { next(err); }
});

// POST /api/posts/:uuid/reactions — toggle reaction
router.post('/:uuid/reactions', async (req, res, next) => {
  try {
    // Only on a post the user can see (the service checks).
    const { added, post, emoji } = await toggleReaction(ctxFromRequest(req), req.params.uuid, req.body.emoji || undefined);

    // Return updated reaction info
    const allReactions = await db('post_reactions')
      .where({ post_id: post.id })
      .leftJoin('users', 'post_reactions.user_id', 'users.id')
      .leftJoin('contacts as rc', 'post_reactions.contact_id', 'rc.id')
      .leftJoin('portal_guests', 'post_reactions.portal_guest_id', 'portal_guests.id')
      .select('rc.first_name as contact_first', 'rc.last_name as contact_last',
        'rc.uuid as contact_uuid', 'post_reactions.contact_id',
        'users.first_name as user_first', 'users.last_name as user_last',
        'users.linked_contact_id as user_linked_contact_id',
        'portal_guests.display_name as guest_name');
    // Lightweight response — only first names (max 3) for display
    const toggleLinkedIds = [...new Set(allReactions.map(r => r.user_linked_contact_id).filter(Boolean))];
    const toggleLinkedMap = new Map();
    if (toggleLinkedIds.length) {
      const lc = await db('contacts').whereIn('id', toggleLinkedIds).select('id', 'first_name');
      for (const c of lc) toggleLinkedMap.set(c.id, c);
    }
    const names = [];
    for (const r of allReactions) {
      if (names.length >= 3) break;
      const linked = toggleLinkedMap.get(r.user_linked_contact_id);
      const firstName = r.contact_first || r.guest_name || linked?.first_name || r.user_first;
      if (firstName) names.push(firstName);
    }
    res.json({
      action: added ? 'added' : 'removed',
      emoji,
      reaction_count: allReactions.length,
      reaction_names: names,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
