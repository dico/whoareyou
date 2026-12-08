import { Router } from 'express';
import { db } from '../db.js';
import { AppError } from '../utils/errors.js';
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

// GET /api/relationships/family-tree/:contactUuid — generation-based family tree
router.get('/family-tree/:contactUuid', async (req, res, next) => {
  try {
    const contact = await db('contacts')
      .where({ uuid: req.params.contactUuid, tenant_id: req.tenantId })
      .whereNull('deleted_at')
      .modify((q) => { if (!req.showSensitive) q.where('is_sensitive', false); })
      .first();
    if (!contact) throw new AppError('Contact not found', 404);

    const maxGen = Math.min(Math.max(parseInt(req.query.generations) || 3, 1), 6);

    // Get all family relationships (parent/child/spouse/sibling only)
    const familyTypes = await db('relationship_types')
      .whereIn('name', ['parent', 'spouse', 'sibling', 'partner', 'cohabitant', 'boyfriend_girlfriend', 'stepparent'])
      .select('id', 'name', 'inverse_name');
    const typeMap = new Map(familyTypes.map(t => [t.id, t]));
    const typeIds = familyTypes.map(t => t.id);

    const allRels = await db('relationships')
      .where({ tenant_id: req.tenantId })
      .whereIn('relationship_type_id', typeIds)
      .select('contact_id', 'related_contact_id', 'relationship_type_id');

    // Build adjacency with typed edges
    const adj = new Map();
    const addEdge = (from, to, type) => {
      if (!adj.has(from)) adj.set(from, []);
      adj.get(from).push({ otherId: to, type });
    };
    for (const r of allRels) {
      const t = typeMap.get(r.relationship_type_id);
      if (!t) continue;
      addEdge(r.contact_id, r.related_contact_id, t.name);
      addEdge(r.related_contact_id, r.contact_id, t.inverse_name);
    }

    const partnerTypes = new Set(['spouse', 'partner', 'boyfriend_girlfriend', 'cohabitant']);
    const parentType = new Set(['parent', 'stepparent']);
    const childType = new Set(['child', 'stepchild']);

    // Assign generations using BFS from root (generation 0)
    // Parents = gen-1, children = gen+1, partners = same gen, siblings = same gen
    const generations = new Map(); // id → generation number
    const visited = new Set();
    const queue = [{ id: contact.id, gen: 0, via: 'root' }];
    generations.set(contact.id, 0);
    visited.add(contact.id);

    // Two-pass BFS: ancestors up, then descendants down from root
    // This prevents cross-traversal (going up then back down into uncle/cousin branches)

    // Convention: adj[me] has {otherId, type} where type is what OTHER is TO ME
    // "parent" in adj → other is my parent → gen - 1
    // "child" in adj → other is my child → gen + 1

    // Pass 1: Go UP — follow "parent" edges (other is my parent)
    const upQueue = [{ id: contact.id, gen: 0 }];
    while (upQueue.length) {
      const { id: cid, gen } = upQueue.shift();
      for (const edge of (adj.get(cid) || [])) {
        if (visited.has(edge.otherId)) continue;
        if (parentType.has(edge.type)) {
          const nextGen = gen - 1;
          if (Math.abs(nextGen) > maxGen) continue;
          visited.add(edge.otherId);
          generations.set(edge.otherId, nextGen);
          upQueue.push({ id: edge.otherId, gen: nextGen });
        }
      }
    }

    // Pass 2: Go DOWN — follow "child" edges (other is my child)
    const downQueue = [{ id: contact.id, gen: 0 }];
    const downVisited = new Set([contact.id]);
    while (downQueue.length) {
      const { id: cid, gen } = downQueue.shift();
      for (const edge of (adj.get(cid) || [])) {
        if (downVisited.has(edge.otherId)) continue;
        if (childType.has(edge.type)) {
          const nextGen = gen + 1;
          if (nextGen > maxGen) continue;
          downVisited.add(edge.otherId);
          if (!visited.has(edge.otherId)) {
            visited.add(edge.otherId);
            generations.set(edge.otherId, nextGen);
          }
          downQueue.push({ id: edge.otherId, gen: nextGen });
        }
      }
    }

    // Pass 3: Add siblings of root (same generation)
    for (const edge of (adj.get(contact.id) || [])) {
      if (edge.type === 'sibling' && !visited.has(edge.otherId)) {
        visited.add(edge.otherId);
        generations.set(edge.otherId, 0);
      }
    }

    // Pass 4: Add partners of all reachable nodes (same generation, no further traversal)
    const reachableIds = [...visited];
    for (const rid of reachableIds) {
      for (const edge of (adj.get(rid) || [])) {
        if (partnerTypes.has(edge.type) && !visited.has(edge.otherId)) {
          visited.add(edge.otherId);
          generations.set(edge.otherId, generations.get(rid));
        }
      }
    }

    // Fetch contact details. Sensitive contacts are pruned from the tree
    // unless sensitive mode is on — orphaned edges are dropped below since
    // nodeIds won't contain the missing endpoint.
    const contactIds = [...generations.keys()];
    const contacts = contactIds.length ? await db('contacts')
      .whereIn('id', contactIds)
      .whereNull('deleted_at')
      .modify((q) => { if (!req.showSensitive) q.where('is_sensitive', false); })
      .select('id', 'uuid', 'first_name', 'last_name', 'birth_year', 'deceased_date',
        db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`)
      ) : [];

    const nodes = contacts.map(c => ({
      id: c.id, uuid: c.uuid, first_name: c.first_name, last_name: c.last_name,
      birth_year: c.birth_year, deceased_date: c.deceased_date, avatar: c.avatar,
      generation: generations.get(c.id),
      is_root: c.id === contact.id,
    }));

    // Build edges between nodes in the tree. nodeIds = surviving contacts
    // (sensitive filter may have removed some), so edges to pruned nodes
    // are dropped automatically.
    const nodeIds = new Set(contacts.map(c => c.id));
    const edges = [];
    const edgeSet = new Set();
    for (const r of allRels) {
      if (!nodeIds.has(r.contact_id) || !nodeIds.has(r.related_contact_id)) continue;
      const t = typeMap.get(r.relationship_type_id);
      if (!t) continue;
      const key = `${Math.min(r.contact_id, r.related_contact_id)}-${Math.max(r.contact_id, r.related_contact_id)}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      edges.push({ from: r.contact_id, to: r.related_contact_id, type: t.name });
    }

    // Find missing parents (nodes that should have 2 parents but don't)
    const placeholders = [];
    let placeholderId = -100;
    for (const node of nodes) {
      const nodeRels = adj.get(node.id) || [];
      const parentCount = nodeRels.filter(e => parentType.has(e.type) && nodeIds.has(e.otherId)).length;
      const hasPartner = nodeRels.some(e => partnerTypes.has(e.type) && nodeIds.has(e.otherId));

      // If this node has exactly 1 parent and that parent has no partner in the tree, add placeholder
      if (parentCount === 1 && node.generation < 0) {
        const parentId = nodeRels.find(e => parentType.has(e.type) && nodeIds.has(e.otherId))?.otherId;
        if (parentId) {
          const parentRels = adj.get(parentId) || [];
          const parentHasPartner = parentRels.some(e => partnerTypes.has(e.type) && nodeIds.has(e.otherId));
          if (!parentHasPartner) {
            const pid = placeholderId--;
            placeholders.push({
              id: pid, uuid: null, first_name: '?', last_name: '',
              generation: generations.get(parentId),
              is_placeholder: true,
            });
            edges.push({ from: parentId, to: pid, type: 'spouse' });
          }
        }
      }
    }

    res.json({
      rootId: contact.id,
      nodes: [...nodes, ...placeholders],
      edges,
    });
  } catch (err) { next(err); }
});

// GET /api/relationships/tree/:contactUuid — get relationship tree for visualization
router.get('/tree/:contactUuid', async (req, res, next) => {
  try {
    const contact = await db('contacts')
      .where({ uuid: req.params.contactUuid, tenant_id: req.tenantId })
      .whereNull('deleted_at')
      .modify((q) => { if (!req.showSensitive) q.where('is_sensitive', false); })
      .first();
    if (!contact) throw new AppError('Contact not found', 404);

    // Query params: depth (1-6, default 3), categories (comma-separated, default 'family')
    const maxDepth = Math.min(Math.max(parseInt(req.query.depth) || 3, 1), 6);
    const categories = (req.query.categories || 'family').split(',').map(c => c.trim()).filter(Boolean);

    // Get all relationships in the tenant filtered by category
    let relsQuery = db('relationships')
      .join('relationship_types', 'relationships.relationship_type_id', 'relationship_types.id')
      .where({ 'relationships.tenant_id': req.tenantId })
      .select(
        'relationships.contact_id', 'relationships.related_contact_id',
        'relationship_types.name as type', 'relationship_types.inverse_name',
        'relationship_types.category'
      );

    if (!categories.includes('all')) {
      relsQuery = relsQuery.whereIn('relationship_types.category', categories);
    }

    const allRels = await relsQuery;

    // BFS from the contact to find connected members (configurable depth)
    // Partners are included at same depth but don't expand further from partner's family
    const partnerTypes = new Set(['spouse', 'partner', 'boyfriend_girlfriend', 'cohabitant']);
    const visited = new Set();
    const nodes = new Map();
    const edges = [];
    const queue = [{ id: contact.id, depth: 0, isPartner: false }];
    visited.add(contact.id);

    while (queue.length) {
      const { id: currentId, depth, isPartner } = queue.shift();
      if (depth > maxDepth) continue;

      for (const rel of allRels) {
        let otherId, relType;
        if (rel.contact_id === currentId) {
          otherId = rel.related_contact_id;
          relType = rel.type;
        } else if (rel.related_contact_id === currentId) {
          otherId = rel.contact_id;
          relType = rel.inverse_name;
        } else continue;

        edges.push({ from: currentId, to: otherId, type: relType });

        if (!visited.has(otherId)) {
          visited.add(otherId);
          const isPartnerEdge = partnerTypes.has(relType);
          if (isPartnerEdge) {
            // Partner: include at same depth, but mark as partner (won't expand their parents/siblings)
            queue.push({ id: otherId, depth, isPartner: true });
          } else if (!isPartner) {
            // Non-partner: expand normally (but nodes reached via partner don't expand further)
            queue.push({ id: otherId, depth: depth + 1, isPartner: false });
          }
          // If isPartner and non-partner edge: this is partner's family — skip (don't queue)
        }
      }
    }

    // Fetch contact details for all visited nodes. Sensitive contacts are
    // pruned unless sensitive mode is on; orphaned edges are dropped below.
    if (visited.size) {
      const contacts = await db('contacts')
        .whereIn('id', [...visited])
        .whereNull('deleted_at')
        .modify((q) => { if (!req.showSensitive) q.where('is_sensitive', false); })
        .select(
          'id', 'uuid', 'first_name', 'last_name', 'birth_year', 'deceased_date',
          db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`)
        );

      for (const c of contacts) {
        nodes.set(c.id, {
          id: c.id, uuid: c.uuid,
          first_name: c.first_name, last_name: c.last_name,
          birth_year: c.birth_year, deceased_date: c.deceased_date, avatar: c.avatar,
          is_root: c.id === contact.id,
        });
      }
    }

    // Deduplicate edges (A→B and B→A are the same relationship), and drop
    // any edge whose endpoints didn't survive the sensitive filter.
    const uniqueEdges = [];
    const edgeSet = new Set();
    for (const e of edges) {
      if (!nodes.has(e.from) || !nodes.has(e.to)) continue;
      const key = [Math.min(e.from, e.to), Math.max(e.from, e.to)].join('-');
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        uniqueEdges.push(e);
      }
    }

    res.json({
      rootId: contact.id,
      nodes: [...nodes.values()],
      edges: uniqueEdges,
    });
  } catch (err) {
    next(err);
  }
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
