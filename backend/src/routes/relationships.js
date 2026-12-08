import { Router } from 'express';
import { db } from '../db.js';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { RelationshipInput, RelationshipPatch, SuggestionDismissal } from '../contracts.ts';
import { addRelationship, removeRelationship, updateRelationship } from '../domain/relationships/service.ts';
import { consistencyIssues } from '../domain/relationships/consistency.ts';
import {
  dismissSuggestion,
  dismissedSuggestions,
  familySuggestions,
  restoreSuggestion
} from '../domain/relationships/suggestions.ts';

// The family graph the app draws is GET /api/relationships/graph (http/routes/contacts.ts,
// domain/relationships/queries.ts), with only the people the caller may see. v1's
// /family-tree/:uuid and /tree/:uuid are gone with v1 (v2-plan §10, 2026-12-08).

const router = Router();

// GET /api/relationships/types — list available relationship types
router.get('/types', async (req, res, next) => {
  try {
    const types = await db('relationship_types')
      .where(function () {
        this.whereNull('tenant_id').orWhere('tenant_id', req.tenantId);
      })
      .select('id', 'name', 'inverse_name', 'category')
      .orderBy('category')
      .orderBy('name');

    res.json({ types });
  } catch (err) {
    next(err);
  }
});

// POST /api/relationships — create relationship between two contacts (domain/relationships)
router.post('/', async (req, res, next) => {
  try {
    const { id } = await addRelationship(ctxFromRequest(req), parse(RelationshipInput, req.body));
    res.status(201).json({ message: 'Relationship created', id });
  } catch (err) {
    next(err);
  }
});

// Opprydding (domain/relationships/suggestions.ts and consistency.ts): only relationships
// between people the caller may see.
// GET /api/relationships/suggestions — family links that seem to be missing
router.get('/suggestions', async (req, res, next) => {
  try {
    res.json(await familySuggestions(ctxFromRequest(req)));
  } catch (err) { next(err); }
});

// POST /api/relationships/suggestions/dismiss — set a suggestion aside
router.post('/suggestions/dismiss', async (req, res, next) => {
  try {
    res.json(await dismissSuggestion(ctxFromRequest(req), parse(SuggestionDismissal, req.body)));
  } catch (err) { next(err); }
});

// POST /api/relationships/suggestions/restore — bring it back
router.post('/suggestions/restore', async (req, res, next) => {
  try {
    res.json(await restoreSuggestion(ctxFromRequest(req), parse(SuggestionDismissal, req.body)));
  } catch (err) { next(err); }
});

// GET /api/relationships/suggestions/dismissed — suggestions set aside
router.get('/suggestions/dismissed', async (req, res, next) => {
  try {
    res.json(await dismissedSuggestions(ctxFromRequest(req)));
  } catch (err) { next(err); }
});

// GET /api/relationships/consistency — relationships that do not add up
router.get('/consistency', async (req, res, next) => {
  try {
    res.json(await consistencyIssues(ctxFromRequest(req)));
  } catch (err) { next(err); }
});

// PUT /api/relationships/:id — update relationship (domain/relationships)
router.put('/:id', async (req, res, next) => {
  try {
    await updateRelationship(ctxFromRequest(req), Number(req.params.id), parse(RelationshipPatch, req.body));
    res.json({ message: 'Relationship updated' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/relationships/:id
router.delete('/:id', async (req, res, next) => {
  try {
    await removeRelationship(ctxFromRequest(req), Number(req.params.id));
    res.json({ message: 'Relationship deleted' });
  } catch (err) {
    next(err);
  }
});

export default router;
