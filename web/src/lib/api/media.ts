// Photos under /uploads need the login, and an <img> cannot send a header, so the token goes
// in the query string, as in v1 (frontend/js/utils/auth-url.js). Only lib/api reads the token.

export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (!path.startsWith('/uploads/') || path.includes('token=')) return path;
  const token = localStorage.getItem('token');
  if (!token) return path;
  return `${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}
