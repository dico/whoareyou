// Photos under /uploads need the login, and an <img> cannot send a header, so the access token
// goes in the query string, as in v1 (frontend/js/utils/auth-url.js). It is the short-lived one
// (15 minutes), never the refresh token. Only lib/api reads the token.
import { currentToken } from './auth.ts';
import { apiBlob } from './client.ts';

export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (!path.startsWith('/uploads/') || path.includes('token=')) return path;
  const token = currentToken();
  if (!token) return path;
  return `${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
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
