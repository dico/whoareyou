import { Router } from 'express';
import { db } from '../db.js';
import { AppError } from '../utils/errors.js';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { AddressInput, AddressLink, AddressMergeInput, AddressMoveOut, AddressPatch } from '../contracts.ts';
import {
  addAddress, linkAddress, moveIn, moveOut, unlinkAddress, updateAddress,
} from '../domain/addresses/service.ts';
import { addressMap } from '../domain/addresses/queries.ts';
import { requirePermission } from '../domain/auth/permissions.ts';
import { addressDuplicates, mergeAddresses } from '../domain/addresses/duplicates.ts';

const router = Router();

// GET /api/addresses/map — addresses with coordinates and who lives there (domain/addresses)
router.get('/map', async (req, res, next) => {
  try {
    res.json(await addressMap(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
});

// GET /api/addresses/search — find who lives at/near an address
router.get('/search', async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q) throw new AppError('Search query required');

    const results = await db('addresses')
      .join('contact_addresses', 'addresses.id', 'contact_addresses.address_id')
      .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
      .where('addresses.tenant_id', req.tenantId)
      .whereNull('contacts.deleted_at')
      .whereNull('contact_addresses.moved_out_at')
      .where(function () {
        this.where('addresses.street', 'like', `%${q}%`)
          .orWhere('addresses.city', 'like', `%${q}%`)
          .orWhere('addresses.postal_code', 'like', `%${q}%`)
          .orWhere('contacts.first_name', 'like', `%${q}%`)
          .orWhere('contacts.last_name', 'like', `%${q}%`);
      })
      .select(
        'addresses.id as address_id',
        'addresses.street', 'addresses.postal_code', 'addresses.city',
        'addresses.latitude', 'addresses.longitude',
        'contacts.uuid', 'contacts.first_name', 'contacts.last_name',
        'contact_addresses.label'
      );

    res.json({ results });
  } catch (err) {
    next(err);
  }
});

// GET /api/addresses/duplicates — the same address stored more than once (domain/addresses)
router.get('/duplicates', async (req, res, next) => {
  try {
    res.json(await addressDuplicates(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
});

// POST /api/addresses/merge — the copies become one (admins, domain/addresses)
router.post('/merge', async (req, res, next) => {
  try {
    // Clean-up (domain/auth/permissions.ts), as merging people
    await requirePermission(ctxFromRequest(req), 'cleanup');
    res.json(await mergeAddresses(ctxFromRequest(req), parse(AddressMergeInput, req.body)));
  } catch (err) {
    next(err);
  }
});

// GET /api/addresses/:id — address detail with current and previous residents
router.get('/:id', async (req, res, next) => {
  try {
    const address = await db('addresses')
      .where({ id: req.params.id, tenant_id: req.tenantId })
      .first();
    if (!address) throw new AppError('Address not found', 404);

    const [currentResidents, previousResidents] = await Promise.all([
      db('contact_addresses')
        .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
        .where({ 'contact_addresses.address_id': address.id, 'contact_addresses.tenant_id': req.tenantId })
        .whereNull('contacts.deleted_at')
        .whereNull('contact_addresses.moved_out_at')
        .select(
          'contacts.uuid', 'contacts.first_name', 'contacts.last_name',
          'contact_addresses.label', 'contact_addresses.moved_in_at',
          db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`)
        )
        .orderBy('contacts.first_name'),

      db('contact_addresses')
        .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
        .where({ 'contact_addresses.address_id': address.id, 'contact_addresses.tenant_id': req.tenantId })
        .whereNull('contacts.deleted_at')
        .whereNotNull('contact_addresses.moved_out_at')
        .select(
          'contacts.uuid', 'contacts.first_name', 'contacts.last_name',
          'contact_addresses.label', 'contact_addresses.moved_in_at', 'contact_addresses.moved_out_at',
          db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`)
        )
        .orderBy('contact_addresses.moved_out_at', 'desc'),
    ]);

    res.json({
      address: {
        id: address.id,
        street: address.street,
        street2: address.street2,
        postal_code: address.postal_code,
        city: address.city,
        country: address.country,
        latitude: address.latitude,
        longitude: address.longitude,
      },
      currentResidents,
      previousResidents,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/addresses — create address and link to contact (domain/addresses)
router.post('/', async (req, res, next) => {
  try {
    const address = await addAddress(ctxFromRequest(req), parse(AddressInput, req.body));
    res.status(201).json({ address });
  } catch (err) {
    next(err);
  }
});

// PUT /api/addresses/:addressId — update address fields, and the person's label
router.put('/:addressId', async (req, res, next) => {
  try {
    await updateAddress(ctxFromRequest(req), Number(req.params.addressId), parse(AddressPatch, req.body));
    res.json({ message: 'Address updated' });
  } catch (err) {
    next(err);
  }
});

// POST /api/addresses/link — link contact to existing address (same address as someone)
router.post('/link', async (req, res, next) => {
  try {
    const address = await linkAddress(ctxFromRequest(req), parse(AddressLink, req.body));
    res.status(201).json({ address });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/addresses/contact/:contactUuid/:addressId/move-out — mark as moved out
router.patch('/contact/:contactUuid/:addressId/move-out', async (req, res, next) => {
  try {
    const { moved_out_at } = parse(AddressMoveOut, req.body);
    await moveOut(ctxFromRequest(req), req.params.contactUuid, Number(req.params.addressId), moved_out_at);
    res.json({ message: 'Marked as moved out' });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/addresses/contact/:contactUuid/:addressId/move-in — undo move-out
router.patch('/contact/:contactUuid/:addressId/move-in', async (req, res, next) => {
  try {
    await moveIn(ctxFromRequest(req), req.params.contactUuid, Number(req.params.addressId));
    res.json({ message: 'Moved back in' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/addresses/contact/:contactUuid/:addressId — unlink contact from address
router.delete('/contact/:contactUuid/:addressId', async (req, res, next) => {
  try {
    await unlinkAddress(ctxFromRequest(req), req.params.contactUuid, Number(req.params.addressId));
    res.json({ message: 'Address unlinked' });
  } catch (err) {
    next(err);
  }
});

export default router;
