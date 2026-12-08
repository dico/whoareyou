// Photos, videos and files under /uploads need the login. An <img> cannot send a header, so the
// server sets an httpOnly cookie for /uploads with every access token (way_media,
// backend/src/http/refresh-cookie.ts), and the browser sends it by itself. The address carries
// no token: before, the access token went in ?token=, and with it into proxy logs, cache keys
// and the history.
import { apiBlob } from './client.ts';

/** The address of a stored file (or anything else) as it is; null for none. */
export function mediaUrl(path: string | null | undefined): string | null {
  return path || null;
}

/**
 * A picture from another site (dragged in from Facebook), fetched by the server
 * (GET /api/media/remote-image, which refuses the local network), as a File to crop and upload
 * like one from the desktop.
 */
export async function remoteImage(url: string): Promise<File> {
  const blob = await apiBlob(`/media/remote-image?url=${encodeURIComponent(url)}`);
  const ending = blob.type.split('/')[1] ?? 'jpg';
  return new File([blob], `picture.${ending === 'jpeg' ? 'jpg' : ending}`, { type: blob.type });
}
