// Tags on photos (docs/features.md «Photo tags»). Thin: read the request, call the domain, answer.
// Mounted in app.js under authenticate + tenantScope.
import type { RequestHandler } from 'express';
import { PhotoTagInput, PhotoTagsQuery } from '../../contracts.ts';
import { photoTags, taggedPhotos } from '../../domain/photos/queries.ts';
import { removeTag, tagPhoto, useAsProfilePhoto } from '../../domain/photos/service.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';
import { parse } from '../parse.ts';

/** GET /api/photo-tags?media=<id> or ?profile=<id> */
export const photoTagsRoute: RequestHandler = async (req, res, next) => {
  try {
    res.json(await photoTags(ctxFromRequest(req), parse(PhotoTagsQuery, req.query)));
  } catch (err) {
    next(err);
  }
};

/** POST /api/photo-tags */
export const addPhotoTagRoute: RequestHandler = async (req, res, next) => {
  try {
    res.status(201).json({ tag: await tagPhoto(ctxFromRequest(req), parse(PhotoTagInput, req.body)) });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/photo-tags/:uuid */
export const removePhotoTagRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    await removeTag(ctxFromRequest(req), req.params.uuid);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

/** POST /api/photo-tags/:uuid/profile-photo */
export const profilePhotoFromTagRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    res.status(201).json({ photo: await useAsProfilePhoto(ctxFromRequest(req), req.params.uuid) });
  } catch (err) {
    next(err);
  }
};

/** GET /api/contacts/:uuid/tagged-photos */
export const taggedPhotosRoute: RequestHandler<{ uuid: string }> = async (req, res, next) => {
  try {
    res.json(await taggedPhotos(ctxFromRequest(req), req.params.uuid));
  } catch (err) {
    next(err);
  }
};
