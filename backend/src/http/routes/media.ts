// A picture from another site for v2 (a photo dragged in from Facebook onto a profile
// picture or a logo): the server fetches it (platform/remote-image.ts) and answers with the
// bytes, and v2 goes on as with a file (crop, then the usual upload). Mounted in app.js
// under authenticate + tenantScope, so only someone signed in can use it.
import type { RequestHandler } from 'express';
import { RemoteImageQuery } from '../../contracts.ts';
import { fetchRemoteImage } from '../../platform/remote-image.ts';
import { parse } from '../parse.ts';

/** GET /api/media/remote-image?url= */
export const remoteImageRoute: RequestHandler = async (req, res, next) => {
  try {
    const { url } = parse(RemoteImageQuery, req.query);
    const image = await fetchRemoteImage(url);
    res
      .set({
        'Content-Type': image.type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox"
      })
      .send(image.body);
  } catch (err) {
    next(err);
  }
};
