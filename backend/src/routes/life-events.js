import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db.js';
import { AppError } from '../utils/errors.js';
import { visibleContacts } from '../domain/contacts/access.ts';
import { requirePermission } from '../domain/auth/permissions.ts';
import { ctxFromRequest } from '../platform/ctx.ts';

const router = Router();

/** A type the household may use: a built-in one or its own, never another household's. */
async function requireType(id, tenantId) {
  const type = await db('life_event_types')
    .where({ id })
    .where((w) => w.whereNull('tenant_id').orWhere('tenant_id', tenantId))
    .first('id');
  if (!type) throw new AppError('Unknown life event type', 400);
}

/** The event, when its main person is one the caller may see; else 404, as if it were not there. */
async function loadEvent(req) {
  const event = await db('life_events')
    .where({ uuid: req.params.uuid, tenant_id: req.tenantId })
    .whereIn('contact_id', db('contacts').modify(visibleContacts(ctxFromRequest(req))).select('contacts.id'))
    .first();
  if (!event) throw new AppError('Life event not found', 404);
  return event;
}

/** Changing someone's life events is changing the person («Endre personer»). */
async function requireEdit(req, contactId) {
  const contact = await db('contacts').where({ id: contactId, tenant_id: req.tenantId }).first('created_by');
  await requirePermission(ctxFromRequest(req), 'contacts.edit', contact);
}

// GET /api/life-events/types — list event types
router.get('/types', async (req, res, next) => {
  try {
    const types = await db('life_event_types')
      .where(function () {
        this.whereNull('tenant_id').orWhere('tenant_id', req.tenantId);
      })
      .orderBy('sort_order')
      .select('id', 'name', 'icon', 'color', 'is_system');

    res.json({ types });
  } catch (err) {
    next(err);
  }
});

// GET /api/life-events — list life events (optionally for a contact)
router.get('/', async (req, res, next) => {
  try {
    const ctx = ctxFromRequest(req);
    const { contact_uuid, limit: rawLimit } = req.query;
    const limit = Math.min(parseInt(rawLimit) || 50, 200);

    let query = db('life_events')
      .join('life_event_types', 'life_events.event_type_id', 'life_event_types.id')
      .join('contacts', 'life_events.contact_id', 'contacts.id')
      .where('life_events.tenant_id', req.tenantId)
      .modify(visibleContacts(ctx));

    if (contact_uuid) {
      const contact = await db('contacts')
        .where({ uuid: contact_uuid })
        .modify(visibleContacts(ctx))
        .first();
      if (!contact) return res.json({ events: [] });
      query = query.where(function () {
        this.where('life_events.contact_id', contact.id)
          .orWhereIn('life_events.id',
            db('life_event_contacts').where('contact_id', contact.id).select('life_event_id')
          );
      });
    }

    const events = await query
      .select(
        'life_events.id', 'life_events.uuid', 'life_events.event_date', 'life_events.description',
        'life_events.remind_annually',
        'life_event_types.name as event_type', 'life_event_types.icon', 'life_event_types.color',
        'contacts.uuid as contact_uuid', 'contacts.first_name', 'contacts.last_name'
      )
      .orderBy('life_events.event_date', 'desc')
      .limit(limit);

    // Get linked contacts for each event
    const eventIds = events.map(e => e.id);
    let linkedContacts = [];
    if (eventIds.length) {
      linkedContacts = await db('life_event_contacts')
        .join('contacts', 'life_event_contacts.contact_id', 'contacts.id')
        .whereIn('life_event_contacts.life_event_id', eventIds)
        .modify(visibleContacts(ctx))
        .select(
          'life_event_contacts.life_event_id',
          'contacts.uuid', 'contacts.first_name', 'contacts.last_name'
        );
    }

    const linkedByEvent = {};
    for (const lc of linkedContacts) {
      if (!linkedByEvent[lc.life_event_id]) linkedByEvent[lc.life_event_id] = [];
      linkedByEvent[lc.life_event_id].push({ uuid: lc.uuid, first_name: lc.first_name, last_name: lc.last_name });
    }

    const result = events.map(e => ({
      ...e,
      linked_contacts: linkedByEvent[e.id] || [],
    }));

    res.json({ events: result });
  } catch (err) {
    next(err);
  }
});

// POST /api/life-events — create life event
router.post('/', async (req, res, next) => {
  try {
    const ctx = ctxFromRequest(req);
    const { contact_uuid, event_type_id, event_date, description, linked_contact_uuids, remind_annually } = req.body;
    if (!contact_uuid || !event_type_id || !event_date) {
      throw new AppError('contact_uuid, event_type_id, and event_date are required');
    }

    const contact = await db('contacts')
      .where({ uuid: contact_uuid })
      .modify(visibleContacts(ctx))
      .first();
    if (!contact) throw new AppError('Contact not found', 404);
    await requirePermission(ctx, 'contacts.edit', contact);
    await requireType(event_type_id, req.tenantId);

    const uuid = uuidv4();

    await db.transaction(async (trx) => {
      const [eventId] = await trx('life_events').insert({
        uuid,
        tenant_id: req.tenantId,
        contact_id: contact.id,
        event_type_id,
        event_date,
        description: description?.trim() || null,
        remind_annually: !!remind_annually,
        created_by: req.user.id,
      });

      // Link additional contacts
      if (linked_contact_uuids?.length) {
        const contacts = await trx('contacts')
          .whereIn('uuid', linked_contact_uuids)
          .modify(visibleContacts(ctx))
          .select('id');

        if (contacts.length) {
          await trx('life_event_contacts').insert(
            contacts.map(c => ({ life_event_id: eventId, contact_id: c.id }))
          );
        }
      }

      // Auto-set deceased_date when "passed_away" event is created
      const eventType = await trx('life_event_types').where({ id: event_type_id }).first();
      if (eventType?.name === 'passed_away') {
        await trx('contacts').where({ id: contact.id }).update({ deceased_date: event_date });
      }
    });

    res.status(201).json({ uuid });
  } catch (err) {
    next(err);
  }
});

// PUT /api/life-events/:uuid — update life event
router.put('/:uuid', async (req, res, next) => {
  try {
    const event = await loadEvent(req);
    await requireEdit(req, event.contact_id);
    const ctx = ctxFromRequest(req);
    if (req.body.event_type_id !== undefined) await requireType(req.body.event_type_id, req.tenantId);

    await db.transaction(async (trx) => {
      const updates = {};
      if (req.body.event_type_id !== undefined) updates.event_type_id = req.body.event_type_id;
      if (req.body.event_date !== undefined) updates.event_date = req.body.event_date;
      if (req.body.description !== undefined) updates.description = req.body.description?.trim() || null;
      if (req.body.remind_annually !== undefined) updates.remind_annually = !!req.body.remind_annually;

      if (Object.keys(updates).length) {
        await trx('life_events').where({ id: event.id }).update(updates);
      }

      // Update linked contacts if provided
      if (req.body.linked_contact_uuids !== undefined) {
        // People the caller cannot see stay linked: the caller does not know they are there.
        await trx('life_event_contacts')
          .where({ life_event_id: event.id })
          .whereIn('contact_id', trx('contacts').modify(visibleContacts(ctx)).select('contacts.id'))
          .del();
        if (req.body.linked_contact_uuids.length) {
          const contacts = await trx('contacts')
            .whereIn('uuid', req.body.linked_contact_uuids)
            .modify(visibleContacts(ctx))
            .select('id');
          if (contacts.length) {
            await trx('life_event_contacts').insert(
              contacts.map(c => ({ life_event_id: event.id, contact_id: c.id }))
            );
          }
        }
      }
    });

    res.json({ message: 'Life event updated' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/life-events/:uuid
router.delete('/:uuid', async (req, res, next) => {
  try {
    const event = await loadEvent(req);
    await requireEdit(req, event.contact_id);

    // Clear deceased_date if deleting a passed_away event
    const eventType = await db('life_event_types').where({ id: event.event_type_id }).first();
    if (eventType?.name === 'passed_away') {
      await db('contacts').where({ id: event.contact_id }).update({ deceased_date: null });
    }

    await db('life_event_contacts').where({ life_event_id: event.id }).del();
    await db('life_events').where({ id: event.id }).del();
    res.json({ message: 'Life event deleted' });
  } catch (err) {
    next(err);
  }
});

export default router;
