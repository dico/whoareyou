// GET /api/events: Server-Sent Events for v2 (docs/conventions.md, Realtime).
// Mounted after authenticate + tenantScope. Each message is a RealtimeMessage
// (shared/contracts/src/realtime.ts) on the default "message" event.
//
// - First message: { type: "hello", keys: [] }.
// - A comment line every 25 s keeps proxies from closing an idle connection.
// - The server closes the stream when the access token expires (at most
//   15 minutes for API tokens), so a connection never outlives its login.
//   The client renews the token and reconnects.
import type { Request, RequestHandler } from 'express';
import type { RealtimeMessage } from '../../contracts.ts';
import { addConnection } from '../../events/subscribers/realtime.ts';
import { ctxFromRequest } from '../../platform/ctx.ts';

export const HEARTBEAT_MS = 25_000;
const MAX_LIFETIME_MS = 15 * 60_000;

/** Milliseconds until the bearer JWT expires (already verified by authenticate). */
function msUntilTokenExpiry(req: Request): number {
  const token = req.headers.authorization?.slice('Bearer '.length) ?? '';
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString());
    if (typeof payload?.exp === 'number') return payload.exp * 1000 - Date.now();
  } catch {
    // API tokens (way_…) are not JWTs
  }
  return MAX_LIFETIME_MS;
}

export const eventsRoute: RequestHandler = (req, res) => {
  const ctx = ctxFromRequest(req);
  const lifetime = Math.min(MAX_LIFETIME_MS, Math.max(0, msUntilTokenExpiry(req)));

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    // nginx (ours and any in front) must pass each message on at once
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive'
  });

  const send = (message: RealtimeMessage) => res.write(`data: ${JSON.stringify(message)}\n\n`);
  res.write('retry: 5000\n\n');
  send({ type: 'hello', keys: [] });

  const remove = addConnection(ctx.tenantId, send, ctx.userId);
  // eslint-disable-next-line no-restricted-globals -- belongs to this connection, not a timed job
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
  const expiry = setTimeout(() => res.end(), lifetime);

  req.on('close', () => {
    clearInterval(heartbeat);
    clearTimeout(expiry);
    remove();
  });
};
