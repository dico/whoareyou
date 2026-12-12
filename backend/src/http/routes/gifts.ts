// v2's gift routes: the plan for an occasion and a person's history, the plan's recipients,
// «Fått», and merging products. Thin: read the request, call the domain, answer. Mounted
// in app.js before v1's gift routes, under authenticate + tenantScope.
import type { RequestHandler } from 'express';
import {
  GiverLinkInput,
  ProductMergeInput,
  ReceivedInput,
  RecipientPatch,
  RecipientsInput,
  ShopOrderInput
} from '../../contracts.ts';
import { earlierRecipients, giftHistory, giftPlanning, shoppingList } from '../../domain/gifts/planning.ts';
import {
  addReceived,
  addRecipients,
  deleteRecipient,
  linkGiver,
  mergeProducts,
  updateRecipient
} from '../../domain/gifts/plan-writes.ts';
import { orderShops } from '../../domain/gifts/service.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { parse } from '../parse.ts';

/** GET /api/gifts/planning?event=<uuid> */
export const giftPlanningRoute: RequestHandler = async (req, res, next) => {
  try {
    const event = typeof req.query.event === 'string' && req.query.event ? req.query.event : undefined;
    res.json(await giftPlanning(ctxFromRequest(req), event));
  } catch (err) {
    next(err);
  }
};

/** GET /api/gifts/shopping */
export const shoppingListRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await shoppingList(ctxFromRequest(req)));
  } catch (err) {
    next(err);
  }
};

/** PUT /api/gifts/products/:uuid/shops */
export const orderShopsRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    await orderShops(ctxFromRequest(req), req.params.uuid, parse(ShopOrderInput, req.body));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

/** GET /api/gifts/planning/earlier?event=<uuid> */
export const earlierRecipientsRoute: RequestHandler = async (req, res, next) => {
  try {
    const event = typeof req.query.event === 'string' ? req.query.event : '';
    res.json(await earlierRecipients(ctxFromRequest(req), event));
  } catch (err) {
    next(err);
  }
};

/** GET /api/gifts/history/:contactUuid */
export const giftHistoryRoute: RequestHandler<{ contactUuid: string }> = async (req, res, next) => {
  try {
    res.json(await giftHistory(ctxFromRequest(req), req.params.contactUuid));
  } catch (err) {
    next(err);
  }
};

/** POST /api/gifts/events/:uuid/recipients: answers 201 with the new uuids. */
export const addRecipientsRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    const { recipients } = parse(RecipientsInput, req.body);
    res.status(201).json(await addRecipients(ctxFromRequest(req), req.params.uuid, recipients));
  } catch (err) {
    next(err);
  }
};

/** PUT /api/gifts/recipients/:uuid */
export const updateRecipientRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    await updateRecipient(ctxFromRequest(req), req.params.uuid, parse(RecipientPatch, req.body));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/gifts/recipients/:uuid */
export const deleteRecipientRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    await deleteRecipient(ctxFromRequest(req), req.params.uuid);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

/** POST /api/gifts/events/:uuid/received: answers 201 with the new gifts' uuids. */
export const addReceivedRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    res.status(201).json(await addReceived(ctxFromRequest(req), req.params.uuid, parse(ReceivedInput, req.body)));
  } catch (err) {
    next(err);
  }
};

/** PUT /api/gifts/events/:uuid/givers */
export const linkGiverRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    await linkGiver(ctxFromRequest(req), req.params.uuid, parse(GiverLinkInput, req.body));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

/** POST /api/gifts/products/:uuid/merge */
export const mergeProductsRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    const { into_uuid } = parse(ProductMergeInput, req.body);
    await mergeProducts(ctxFromRequest(req), req.params.uuid, into_uuid);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
