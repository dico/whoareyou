import { Router } from 'express';
import { AppError } from '../utils/errors.js';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import {
  AddressInput, AddressLink, AddressMergeInput, AddressMoveOut, AddressPatch, AddressStayPatch,
} from '../contracts.ts';
import {
  addAddress, changeResident, linkAddress, moveIn, moveOut, unlinkAddress, updateAddress,
} from '../domain/addresses/service.ts';
import { addressDetail, addressMap, searchAddresses } from '../domain/addresses/queries.ts';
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

// GET /api/addresses/search — where people you can see live, by street, town or name
// (domain/addresses)
router.get('/search', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    if (!q.trim()) throw new AppError('Search query required');
    res.json(await searchAddresses(ctxFromRequest(req), q));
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

// GET /api/addresses/:id — the address, and who you can see living there now and before
// (domain/addresses)
router.get('/:id', async (req, res, next) => {
  try {
    res.json(await addressDetail(ctxFromRequest(req), Number(req.params.id)));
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

// PATCH /api/addresses/residents/:linkId — when someone moved in and out (the address page)
router.patch('/residents/:linkId', async (req, res, next) => {
  try {
    await changeResident(ctxFromRequest(req), Number(req.params.linkId), parse(AddressStayPatch, req.body));
    res.json({ message: 'Resident updated' });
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
