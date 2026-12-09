import { Router } from 'express';
import { db } from '../db.js';
import { loadGroupTree, descendantIds } from '../utils/group-tree.js';
import { AppError } from '../utils/errors.js';
import { filterSensitiveContacts, filterSensitivePosts, stripSensitiveContacts } from '../utils/sensitive.js';
import { getLinkedContactId } from '../utils/tenant.js';
import { filterVisibleContacts, filterVisiblePosts } from '../utils/visibility.js';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { ContactFieldInput, ContactFieldPatch, ContactInput, ContactPatch, DuplicateDismissal, MergeInput } from '../contracts.ts';
import { addField, createContact, removeField, updateContact, updateField } from '../domain/contacts/service.ts';
import { contactDetailRoute, savedContact } from '../http/routes/contacts.ts';
import { emptyBin, listBin, purgeContact, restoreContact } from '../domain/contacts/bin.ts';
import { requirePermission } from '../domain/auth/permissions.ts';
import { dismissDuplicate, dismissedDuplicates, findDuplicates, restoreDuplicate } from '../domain/contacts/duplicates.ts';
import { mergeContacts, mergePreview } from '../domain/contacts/merge.ts';
import { normalizedPhoneSql, phoneDigits } from '../utils/phone-search.js';

const router = Router();

// The tools (the bin, duplicates and merging people) are clean-up: admins, and whoever they
// let (domain/auth/permissions.ts). The bin's services check it too.
router.use('/tools', async (req, res, next) => {
  try {
    await requirePermission(ctxFromRequest(req), 'cleanup');
    next();
  } catch (err) {
    next(err);
  }
});

// GET /api/contacts — list contacts
router.get('/', async (req, res, next) => {
  try {
    const { search, label, favorite, sort, order, page, limit: rawLimit } = req.query;
    const limit = Math.min(parseInt(rawLimit) || 50, 200);
    const offset = ((parseInt(page) || 1) - 1) * limit;

    let query = db('contacts')
      .where('contacts.tenant_id', req.tenantId)
      .whereNull('contacts.deleted_at')
      .modify(filterVisibleContacts(req))
      .modify(filterSensitiveContacts(req));

    // Search
    if (search) {
      const terms = search.trim().split(/\s+/).filter(Boolean);
      // Each term must match somewhere (AND logic across words)
      for (const term of terms) {
        const like = `%${term}%`;
        query = query.where(function () {
          this.where('contacts.first_name', 'like', like)
            .orWhere('contacts.last_name', 'like', like)
            .orWhere('contacts.nickname', 'like', like)
            .orWhere('contacts.how_we_met', 'like', like)
            .orWhere('contacts.notes', 'like', like);
        });
      }
      // Score: exact first_name start ranks highest
      const firstTerm = terms[0];
      query = query.orderByRaw(`
        CASE
          WHEN contacts.first_name LIKE ? THEN 0
          WHEN contacts.first_name LIKE ? THEN 1
          WHEN contacts.last_name LIKE ? THEN 2
          ELSE 3
        END ASC
      `, [`${firstTerm}%`, `%${firstTerm}%`, `${firstTerm}%`]);
    }

    // Filter by birth year
    if (req.query.birth_year) {
      query = query.where('contacts.birth_year', parseInt(req.query.birth_year));
    }

    // Filter by favorite
    if (favorite === 'true') {
      query = query.where('contacts.is_favorite', true);
    }

    // Filter by label
    if (label) {
      query = query
        .join('contact_labels', 'contacts.id', 'contact_labels.contact_id')
        .join('labels', 'contact_labels.label_id', 'labels.id')
        .where('labels.name', label);
    }

    // Filter by company/group
    if (req.query.company) {
      const companyRow = await db('companies').where({ uuid: req.query.company, tenant_id: req.tenantId }).first();
      if (companyRow) {
        // company_active=true limits to current members (no end_date);
        // company_subgroups=true also counts members of its subgroups
        const groupIds = req.query.company_subgroups === 'true'
          ? descendantIds(await loadGroupTree(req.tenantId), companyRow.id)
          : [companyRow.id];
        const memberQuery = db('contact_companies').whereIn('company_id', groupIds);
        if (req.query.company_active === 'true') memberQuery.whereNull('end_date');
        query = query.whereIn('contacts.id', memberQuery.select('contact_id'));
      }
    }

    // Count total
    const [{ count }] = await query.clone().count('contacts.id as count');

    // Sort
    const sortField = {
      name: 'contacts.last_name',
      first_name: 'contacts.first_name',
      last_contacted: 'contacts.last_contacted_at',
      last_viewed: 'cv.viewed_at',
      created: 'contacts.created_at',
    }[sort] || 'contacts.first_name';
    const sortOrder = order === 'desc' ? 'desc' : 'asc';

    // Per-user "last viewed" via contact_views. LEFT JOIN so contacts the
    // current user has never opened still appear in unrelated sorts; only
    // sort=last_viewed and frontend filtering on `last_viewed_at` make use
    // of the value.
    const contacts = await query
      .leftJoin('contact_views as cv', function () {
        this.on('cv.contact_id', 'contacts.id')
          .andOn('cv.user_id', '=', db.raw('?', [req.user.id]));
      })
      .select(
        'contacts.uuid', 'contacts.first_name', 'contacts.last_name',
        'contacts.nickname', 'contacts.birth_day', 'contacts.birth_month', 'contacts.birth_year',
        'contacts.deceased_date', 'contacts.is_favorite',
        'contacts.last_contacted_at', 'contacts.created_at',
        'contacts.visibility', 'contacts.is_sensitive'
      )
      .select(db.raw('cv.viewed_at as last_viewed_at'))
      .select(db.raw(`(
        SELECT cp.thumbnail_path FROM contact_photos cp
        WHERE cp.contact_id = contacts.id AND cp.is_primary = true
        LIMIT 1
      ) as avatar`))
      .orderBy(sortField, sortOrder)
      .limit(limit)
      .offset(offset);

    res.json({
      contacts,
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

// GET /api/contacts/mention-suggestions — smart-sorted contacts for @-mention dropdown
// Order: favorites first, then by how many posts the current user has tagged the
// contact in, then alphabetically. Defined before /:uuid to avoid route collision.
router.get('/mention-suggestions', async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    const limit = Math.min(parseInt(req.query.limit) || 6, 20);
    const linkedContactId = await getLinkedContactId(req.user.id, req.tenantId);

    let query = db('contacts')
      .where('contacts.tenant_id', req.tenantId)
      .whereNull('contacts.deleted_at')
      .modify(filterVisibleContacts(req))
      .modify(filterSensitiveContacts(req));

    if (q) {
      const like = `%${q}%`;
      query = query.where(function () {
        this.where('contacts.first_name', 'like', like)
          .orWhere('contacts.last_name', 'like', like)
          .orWhere('contacts.nickname', 'like', like);
      });
    }

    // tag_count = how often the current user has tagged this contact.
    // NULL author_contact_id (no linked contact yet) → all zero, falls back to
    // favorites + alphabetic — that's fine.
    const contacts = await query
      .select(
        'contacts.uuid', 'contacts.first_name', 'contacts.last_name',
        'contacts.nickname', 'contacts.is_favorite'
      )
      .select(db.raw(`(
        SELECT cp.thumbnail_path FROM contact_photos cp
        WHERE cp.contact_id = contacts.id AND cp.is_primary = true
        LIMIT 1
      ) as avatar`))
      .select(db.raw(`(
        SELECT COUNT(*) FROM post_contacts pc
        JOIN posts p ON p.id = pc.post_id
        WHERE pc.contact_id = contacts.id
          AND p.author_contact_id = ?
          AND p.deleted_at IS NULL
      ) as tag_count`, [linkedContactId]))
      .orderBy('contacts.is_favorite', 'desc')
      .orderBy('tag_count', 'desc')
      .orderBy('contacts.first_name', 'asc')
      .limit(limit);

    res.json({ contacts });
  } catch (err) {
    next(err);
  }
});

/**
 * The tenant's labels among `wanted`, after checking 'labels.manage' for each label that is
 * put on or taken off the person (domain/auth/permissions.ts; «egne»: labels the caller
 * made). Sending the labels a person already has changes nothing and needs no permission.
 */
async function labelsToSet(req, wanted, contactId = null) {
  const ids = wanted.length
    ? (await db('labels').whereIn('id', wanted).where({ tenant_id: req.tenantId }).select('id')).map((l) => l.id)
    : [];
  const current = contactId === null
    ? []
    : (await db('contact_labels').where({ contact_id: contactId }).select('label_id')).map((r) => r.label_id);
  const changed = [...ids.filter((id) => !current.includes(id)), ...current.filter((id) => !ids.includes(id))];
  if (changed.length) {
    const ctx = ctxFromRequest(req);
    for (const label of await db('labels').whereIn('id', changed).select('id', 'created_by')) {
      await requirePermission(ctx, 'labels.manage', label);
    }
  }
  return ids;
}

// GET /api/contacts/:uuid — get single contact with all details (domain/contacts/detail.ts)
router.get('/:uuid', contactDetailRoute);

// POST /api/contacts — create contact (domain/contacts/service.ts)
router.post('/', async (req, res, next) => {
  try {
    const input = parse(ContactInput, req.body);
    // Labels belong to domain/labels and stay here until that area moves
    // (only this tenant's, and checked before the person is made)
    const labelIds = req.body.labels?.length ? await labelsToSet(req, req.body.labels) : [];
    const contact = await createContact(ctxFromRequest(req), input);
    if (labelIds.length) {
      await db('contact_labels').insert(labelIds.map(labelId => ({ contact_id: contact.id, label_id: labelId })));
    }

    res.status(201).json({
      contact: {
        uuid: contact.uuid,
        first_name: contact.first_name,
        last_name: contact.last_name,
        nickname: contact.nickname,
        birth_day: contact.birth_day,
        birth_month: contact.birth_month,
        birth_year: contact.birth_year,
        is_favorite: !!contact.is_favorite,
        visibility: contact.visibility,
        created_at: contact.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/contacts/:uuid — update contact (domain/contacts/service.ts)
router.put('/:uuid', async (req, res, next) => {
  try {
    const patch = parse(ContactPatch, req.body);
    // Labels: see POST above. Checked before anything is saved.
    let labelIds = null;
    if (req.body.labels !== undefined) {
      const existing = await db('contacts')
        .where({ uuid: req.params.uuid, tenant_id: req.tenantId })
        .whereNull('deleted_at')
        .first('id');
      if (existing) labelIds = await labelsToSet(req, req.body.labels ?? [], existing.id);
    }
    const updated = await updateContact(ctxFromRequest(req), req.params.uuid, patch);
    if (labelIds !== null) {
      await db('contact_labels').where({ contact_id: updated.id }).del();
      if (labelIds.length) {
        await db('contact_labels').insert(labelIds.map((labelId) => ({ contact_id: updated.id, label_id: labelId })));
      }
    }

    res.json({ contact: savedContact(updated) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/contacts/:uuid — soft delete
router.delete('/:uuid', async (req, res, next) => {
  try {
    // No visibility filter on delete — tenant admin should be able to delete any contact
    const contact = await db('contacts')
      .where({ uuid: req.params.uuid, tenant_id: req.tenantId })
      .whereNull('deleted_at')
      .first();

    if (!contact) {
      throw new AppError('Contact not found', 404);
    }
    // The role's permission: everyone, only people they added, or nobody (domain/auth/permissions.ts)
    await requirePermission(ctxFromRequest(req), 'contacts.delete', contact);

    // Prevent deleting contacts linked to user accounts
    const linkedMember = await db('tenant_members')
      .where({ 'tenant_members.linked_contact_id': contact.id, 'tenant_members.tenant_id': req.tenantId })
      .join('users', 'tenant_members.user_id', 'users.id')
      .select('users.first_name')
      .first();
    if (linkedMember) {
      throw new AppError(`Cannot delete — linked to user ${linkedMember.first_name}`, 400);
    }

    // Also check legacy users.linked_contact_id
    const linkedUser = await db('users')
      .where({ linked_contact_id: contact.id, tenant_id: req.tenantId })
      .select('first_name')
      .first();
    if (linkedUser) {
      throw new AppError(`Cannot delete — linked to user ${linkedUser.first_name}`, 400);
    }

    await db('contacts').where({ id: contact.id }).update({ deleted_at: db.fn.now() });

    res.json({ message: 'Contact deleted' });
  } catch (err) {
    next(err);
  }
});

// GET /api/contacts/search/global — search across contacts, posts, and fields
router.get('/search/global', async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q || q.length < 2) {
      return res.json({ contacts: [], posts: [], companies: [] });
    }

    const like = `%${q}%`;

    // A phone number (someone calls: is it someone we know?) or an e-mail address is looked
    // for among the contact's fields too, and the one that matched is shown under the name.
    const digits = phoneDigits(q);
    const email = q.includes('@') ? q.trim() : null;
    const fieldMatch = digits
      ? { type: 'phone', sql: `${normalizedPhoneSql('cf.value')} LIKE ?`, value: `%${digits}%` }
      : email
        ? { type: 'email', sql: 'cf.value LIKE ?', value: `%${email}%` }
        : null;
    const fieldSql = fieldMatch
      ? `FROM contact_fields cf JOIN contact_field_types cft ON cft.id = cf.field_type_id
         WHERE cf.contact_id = contacts.id AND cft.name = '${fieldMatch.type}' AND ${fieldMatch.sql}`
      : null;

    // Search contacts (name, nickname; or a phone number or e-mail)
    const contacts = await db('contacts')
      .where('contacts.tenant_id', req.tenantId)
      .whereNull('contacts.deleted_at')
      .modify(filterVisibleContacts(req))
      .modify(filterSensitiveContacts(req))
      .where(function () {
        // Multi-word search: each term must match somewhere
        this.where(function () {
          const terms = q.trim().split(/\s+/).filter(Boolean);
          for (const term of terms) {
            const tLike = `%${term}%`;
            this.where(function () {
              this.where('contacts.first_name', 'like', tLike)
                .orWhere('contacts.last_name', 'like', tLike)
                .orWhere('contacts.nickname', 'like', tLike);
            });
          }
        });
        if (fieldSql) this.orWhereRaw(`EXISTS (SELECT 1 ${fieldSql})`, [fieldMatch.value]);
      })
      .select(
        'contacts.uuid', 'contacts.first_name', 'contacts.last_name', 'contacts.nickname',
        db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`),
        fieldSql
          ? db.raw(`(SELECT cf.value ${fieldSql} ORDER BY cf.sort_order LIMIT 1) as matched`, [fieldMatch.value])
          : db.raw('NULL as matched')
      )
      .orderByRaw(`CASE WHEN contacts.first_name LIKE ? THEN 0 WHEN contacts.first_name LIKE ? THEN 1 ELSE 2 END ASC`, [`${q.split(/\s+/)[0]}%`, `%${q.split(/\s+/)[0]}%`])
      .limit(10);

    // Search posts
    const posts = await db('posts')
      .where('posts.tenant_id', req.tenantId)
      .whereNull('posts.deleted_at')
      .modify(filterVisiblePosts(req))
      .modify(filterSensitivePosts(req))
      .where('posts.body', 'like', like)
      .select('posts.uuid', 'posts.body', 'posts.post_date', 'posts.contact_id')
      .orderBy('posts.post_date', 'desc')
      .limit(5);

    // Get about-contact for posts
    const postContactIds = posts.map(p => p.contact_id).filter(Boolean);
    let postContacts = new Map();
    if (postContactIds.length) {
      const pcs = await db('contacts').whereIn('id', postContactIds).select('id', 'uuid', 'first_name', 'last_name');
      for (const pc of pcs) postContacts.set(pc.id, pc);
    }

    const postResults = posts.map(p => {
      const about = p.contact_id ? postContacts.get(p.contact_id) : null;
      return {
        uuid: p.uuid,
        body: p.body.length > 120 ? p.body.substring(0, 120) + '...' : p.body,
        post_date: p.post_date,
        about: about ? { uuid: about.uuid, first_name: about.first_name, last_name: about.last_name } : null,
      };
    });

    // Search companies
    const companies = await db('companies')
      .where('companies.tenant_id', req.tenantId)
      .where(function () {
        this.where('companies.name', 'like', like)
          .orWhere('companies.industry', 'like', like);
      })
      .select('companies.uuid', 'companies.name', 'companies.industry', 'companies.type', 'companies.logo_path')
      .limit(5);

    res.json({ contacts, posts: postResults, companies });
  } catch (err) {
    next(err);
  }
});

// GET /api/contacts/birth-years — distinct birth years of the people the caller may see
router.get('/birth-years/list', async (req, res, next) => {
  try {
    const rows = await db('contacts')
      .where({ tenant_id: req.tenantId })
      .whereNull('deleted_at')
      .modify(filterVisibleContacts(req))
      .modify(filterSensitiveContacts(req))
      .whereNotNull('birth_year')
      .distinct('birth_year')
      .orderBy('birth_year', 'desc');
    res.json({ years: rows.map(r => r.birth_year) });
  } catch (err) { next(err); }
});

// GET /api/contacts/upcoming-birthdays — next 30 days of birthdays
router.get('/upcoming-birthdays/list', async (req, res, next) => {
  try {
    // Need at least day+month to calculate upcoming birthdays
    const contacts = await db('contacts')
      .where('contacts.tenant_id', req.tenantId)
      .whereNull('contacts.deleted_at')
      .whereNotNull('contacts.birth_day')
      .whereNotNull('contacts.birth_month')
      .whereNull('contacts.deceased_date') // no "upcoming birthday" for people who have passed away
      .modify(filterVisibleContacts(req))
      .modify(filterSensitiveContacts(req))
      .select(
        'contacts.uuid', 'contacts.first_name', 'contacts.last_name',
        'contacts.birth_day', 'contacts.birth_month', 'contacts.birth_year',
        db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`)
      );

    const today = new Date();
    const upcoming = contacts
      .map(c => {
        const nextBirthday = new Date(today.getFullYear(), c.birth_month - 1, c.birth_day);
        if (nextBirthday < today) nextBirthday.setFullYear(today.getFullYear() + 1);
        const daysUntil = Math.ceil((nextBirthday - today) / (1000 * 60 * 60 * 24));
        const turningAge = c.birth_year ? nextBirthday.getFullYear() - c.birth_year : null;
        return { ...c, days_until: daysUntil, turning_age: turningAge };
      })
      .filter(c => c.days_until <= 30)
      .sort((a, b) => a.days_until - b.days_until);

    res.json({ contacts: upcoming });
  } catch (err) {
    next(err);
  }
});

// GET /api/contacts/field-types — list available field types
router.get('/field-types/list', async (req, res, next) => {
  try {
    const types = await db('contact_field_types')
      .where(function () {
        this.whereNull('tenant_id').orWhere('tenant_id', req.tenantId);
      })
      .orderBy('sort_order')
      .select('id', 'name', 'icon', 'protocol', 'is_system');

    res.json({ types });
  } catch (err) {
    next(err);
  }
});

// POST /api/contacts/:uuid/fields — add contact field (domain/contacts/service.ts)
router.post('/:uuid/fields', async (req, res, next) => {
  try {
    const field = await addField(ctxFromRequest(req), req.params.uuid, parse(ContactFieldInput, req.body));
    res.status(201).json({ field });
  } catch (err) {
    next(err);
  }
});

// PUT /api/contacts/:uuid/fields/:fieldId — update contact field
router.put('/:uuid/fields/:fieldId', async (req, res, next) => {
  try {
    const field = await updateField(
      ctxFromRequest(req), req.params.uuid, Number(req.params.fieldId), parse(ContactFieldPatch, req.body)
    );
    res.json({ field });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/contacts/:uuid/fields/:fieldId — delete contact field
router.delete('/:uuid/fields/:fieldId', async (req, res, next) => {
  try {
    await removeField(ctxFromRequest(req), req.params.uuid, Number(req.params.fieldId));
    res.json({ message: 'Field deleted' });
  } catch (err) {
    next(err);
  }
});

// The bin (domain/contacts/bin.ts): only people the caller could see before they were deleted.
// GET /api/contacts/tools/trash — list soft-deleted contacts
router.get('/tools/trash', async (req, res, next) => {
  try {
    res.json(await listBin(ctxFromRequest(req)));
  } catch (err) { next(err); }
});

// POST /api/contacts/tools/restore/:uuid — restore soft-deleted contact
router.post('/tools/restore/:uuid', async (req, res, next) => {
  try {
    await restoreContact(ctxFromRequest(req), req.params.uuid);
    res.json({ message: 'Contact restored' });
  } catch (err) { next(err); }
});

// DELETE /api/contacts/tools/permanent/:uuid — permanently delete contact and files
router.delete('/tools/permanent/:uuid', async (req, res, next) => {
  try {
    await purgeContact(ctxFromRequest(req), req.params.uuid);
    res.json({ message: 'Contact permanently deleted' });
  } catch (err) { next(err); }
});

// DELETE /api/contacts/tools/empty-trash — permanently delete all trashed contacts
router.delete('/tools/empty-trash', async (req, res, next) => {
  try {
    const count = await emptyBin(ctxFromRequest(req));
    res.json({ message: `${count} contacts permanently deleted` });
  } catch (err) { next(err); }
});

// Opprydding (domain/contacts/duplicates.ts and merge.ts): only people the caller may see.
// GET /api/contacts/tools/duplicates — people who may be the same person
router.get('/tools/duplicates', async (req, res, next) => {
  try {
    res.json(await findDuplicates(ctxFromRequest(req)));
  } catch (err) { next(err); }
});

// POST /api/contacts/tools/dismiss-duplicate — «not the same person»
router.post('/tools/dismiss-duplicate', async (req, res, next) => {
  try {
    res.json(await dismissDuplicate(ctxFromRequest(req), parse(DuplicateDismissal, req.body)));
  } catch (err) { next(err); }
});

// POST /api/contacts/tools/restore-duplicate — back in the list
router.post('/tools/restore-duplicate', async (req, res, next) => {
  try {
    res.json(await restoreDuplicate(ctxFromRequest(req), parse(DuplicateDismissal, req.body)));
  } catch (err) { next(err); }
});

// GET /api/contacts/tools/dismissed-duplicates — pairs marked «not the same person»
router.get('/tools/dismissed-duplicates', async (req, res, next) => {
  try {
    res.json(await dismissedDuplicates(ctxFromRequest(req)));
  } catch (err) { next(err); }
});

// GET /api/contacts/tools/merge-preview?keep_uuid=&merge_uuid= — what a merge would do (admins)
router.get('/tools/merge-preview', async (req, res, next) => {
  try {
    const input = parse(MergeInput, req.query);
    res.json(await mergePreview(ctxFromRequest(req), input.keep_uuid, input.merge_uuid));
  } catch (err) { next(err); }
});

// POST /api/contacts/tools/merge — merge_uuid becomes part of keep_uuid (admins)
router.post('/tools/merge', async (req, res, next) => {
  try {
    const input = parse(MergeInput, req.body);
    res.json(await mergeContacts(ctxFromRequest(req), input.keep_uuid, input.merge_uuid));
  } catch (err) { next(err); }
});

export default router;
