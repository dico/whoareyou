import { Router } from 'express';
import { db } from '../db.js';
import { loadGroupTree, descendantIds } from '../utils/group-tree.js';
import { AppError } from '../utils/errors.js';
import { decodeHtmlEntities } from '../utils/html-entities.js';
import { filterSensitiveContacts, filterSensitivePosts } from '../utils/sensitive.js';
import { filterVisibleContacts, filterVisiblePosts } from '../utils/visibility.js';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { idempotent } from '../platform/idempotency.ts';
import { allowedUrl, fetchPublicPage } from '../platform/remote-image.ts';
import { CommentInput, PostInput, PostPatch, safeLinkPreview } from '../contracts.ts';
import {
  addComment, createPost, deletePost, emptyPostBin, purgePost, removeComment, restorePost, setAuthor,
  setImportedAuthor, toggleReaction, updatePost,
} from '../domain/posts/service.ts';
import { commentView, listComments, listPostBin } from '../domain/posts/queries.ts';
import { photoTaggedPostIds } from '../domain/photos/queries.ts';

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
      // About them, tagged in the post, or tagged in one of its photos (photo_tags)
      query = query.where(function () {
        this.where('posts.contact_id', contactRow.id)
          .orWhereIn('posts.id', db('post_contacts').where('contact_id', contactRow.id).select('post_id'))
          .orWhereIn('posts.id', photoTaggedPostIds(req.tenantId, contactRow.id));
      });
    }

    if (company) {
      const companyRow = await db('companies').where({ uuid: company, tenant_id: req.tenantId }).first();
      if (!companyRow) throw new AppError('Company not found', 404);
      // Written in the group, or tagged with it (post_groups), as on the group's timeline
      const ids = await groupScopeIds(req, companyRow);
      query = query.where((w) => {
        w.whereIn('posts.company_id', ids)
          .orWhereIn('posts.id', db('post_groups').whereIn('company_id', ids).select('post_id'));
      });
    }

    const postIds = await query.select('posts.id');

    // Get all images from those posts
    const media = await db('post_media')
      .whereIn('post_id', postIds.map(p => p.id))
      .where(function () {
        this.where('file_type', 'like', 'image/%');
        // v2 asks for videos too (?videos=1); v1's gallery draws every item as an <img>
        if (req.query.videos === '1') this.orWhere('file_type', 'like', 'video/%');
      })
      .join('posts', 'post_media.post_id', 'posts.id')
      .select(
        'post_media.id', 'post_media.file_path', 'post_media.thumbnail_path', 'post_media.file_type',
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

    // SSRF protection: only public http(s) addresses, on every connection and redirect
    // (platform/remote-image.ts). A refused address is a 400.
    if (typeof url !== 'string') throw new AppError('Invalid URL', 400);
    allowedUrl(url);

    const result = { url, title: '', description: '', image_url: '', site_name: '' };
    try {
      const { html } = await fetchPublicPage(url, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');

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
    } catch (err) {
      // An address inside (perhaps after a redirect) is refused; otherwise return empty
      if (err instanceof AppError && err.statusCode === 400) throw err;
    }

    res.json(result);
  } catch (err) { next(err); }
});

// GET /api/posts/mg-imported — list MomentGarden-imported posts for author reassignment
router.get('/mg-imported', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      throw new AppError('Admin required', 403);
    }
    const contactUuid = req.query.contact_uuid;

    // Only posts the admin may see, by visibility and sensitive mode: the list shows their text
    let query = db('posts')
      .where('posts.tenant_id', req.tenantId)
      .whereNull('posts.deleted_at')
      .modify(filterVisiblePosts(req))
      .modify(filterSensitivePosts(req))
      .whereExists(
        db('post_media')
          .whereRaw('post_media.post_id = posts.id')
          .whereRaw("post_media.external_id LIKE 'mg:%'"),
      );

    if (contactUuid) {
      const contact = await db('contacts').where({ uuid: contactUuid, tenant_id: req.tenantId })
        .modify(filterVisibleContacts(req)).modify(filterSensitiveContacts(req)).first();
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
    if (req.user.role !== 'admin') {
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
    if (req.user.role !== 'admin') {
      throw new AppError('Admin required', 403);
    }
    const { contact_uuid, about_contact_uuid } = req.body;
    if (!contact_uuid) throw new AppError('contact_uuid required', 400);
    const updated = await setImportedAuthor(ctxFromRequest(req), { contact_uuid, about_contact_uuid });
    res.json({ updated });
  } catch (err) { next(err); }
});

// POST /api/posts — create post. Who is notified is decided by the
// notifications subscriber (events/subscribers/notifications.ts). Sent again with the same
// Idempotency-Key (the composer after a network failure), it answers with the first post.
router.post('/', idempotent, async (req, res, next) => {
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
    link_preview: linkPreview ? safeLinkPreview({ url: linkPreview.url, title: linkPreview.title, description: linkPreview.description, image_url: linkPreview.image_url, site_name: linkPreview.site_name }) : null,
  };
}

// ── Comments ──

// GET /api/posts/:uuid/comments: oldest first (domain/posts/queries.ts)
router.get('/:uuid/comments', async (req, res, next) => {
  try {
    res.json(await listComments(ctxFromRequest(req), req.params.uuid));
  } catch (err) {
    next(err);
  }
});

// POST /api/posts/:uuid/comments: answers with the comment as the list shows it
router.post('/:uuid/comments', async (req, res, next) => {
  try {
    // Only on a post the user can see (the service checks), never by a known UUID alone.
    const { body } = parse(CommentInput, req.body);
    const ctx = ctxFromRequest(req);
    const { id } = await addComment(ctx, req.params.uuid, body);
    res.status(201).json({ comment: await commentView(ctx, req.params.uuid, id) });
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
