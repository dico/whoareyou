// Who is asking, for which tenant, and through which door. Middleware builds
// it once per request; services, access rules and events take a Ctx instead
// of `req`, so the same rules apply to the app, API tokens, portal guests,
// import and timed jobs (docs/conventions.md, Backend).
import type { Request } from 'express';
import { UnauthorizedError } from './errors.ts';

export type Actor = 'user' | 'apiToken' | 'portalGuest' | 'system';

/** Where a change came from. Notification rules decide by this. */
export type Source = 'ui' | 'import' | 'portal' | 'api-token' | 'system';

export type Ctx = {
  readonly tenantId: number;
  readonly actor: Actor;
  /** The acting user. null for portal guests and the system. */
  readonly userId: number | null;
  /** The acting portal guest, otherwise null. */
  readonly guestId: number | null;
  readonly source: Source;
  /** Whether sensitive content may be shown (per session; never for tokens or guests). */
  readonly showSensitive: boolean;
  /**
   * The browser tab that sent the request (header X-Way-Tab), passed on in realtime messages
   * so that tab need not refetch what it refetched itself (web/src/lib/api/refetch-batch.ts).
   */
  readonly tab?: string | null;
};

/** A tab id from the app: letters, digits and dashes (a UUID). Anything else is ignored. */
function tabOf(req: Request): string | undefined {
  const tab = req.headers?.['x-way-tab'];
  return typeof tab === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(tab) ? tab : undefined;
}

/** One ctx per request, so the v1 bridge can see whether a service already sent events. */
const perRequest = new WeakMap<Request, Ctx>();

export function ctxFromRequest(req: Request): Ctx {
  const known = perRequest.get(req);
  if (known) return known;
  const ctx = buildCtx(req);
  perRequest.set(req, ctx);
  return ctx;
}

function buildCtx(req: Request): Ctx {
  if (req.portal) {
    return {
      tenantId: req.portal.tenantId,
      actor: 'portalGuest',
      userId: null,
      guestId: req.portal.guestId,
      source: 'portal',
      showSensitive: false
    };
  }
  if (!req.user || !req.tenantId) throw new UnauthorizedError();
  const viaToken = Boolean(req.apiToken);
  const tab = viaToken ? undefined : tabOf(req);
  return {
    tenantId: req.tenantId,
    actor: viaToken ? 'apiToken' : 'user',
    userId: req.user.id,
    guestId: null,
    source: viaToken ? 'api-token' : 'ui',
    showSensitive: !viaToken && Boolean(req.showSensitive),
    ...(tab ? { tab } : {})
  };
}

/** For timed jobs and other work that no person started. */
export function systemCtx(tenantId: number): Ctx {
  return {
    tenantId,
    actor: 'system',
    userId: null,
    guestId: null,
    source: 'system',
    showSensitive: false
  };
}

/**
 * The same caller, through another door: v1's import routes act for the
 * signed-in user but are source 'import', so the notification rules can tell
 * them apart. Events sent for the copy also count for `ctx` (platform/tx.ts).
 */
export function asSource(ctx: Ctx, source: Source): Ctx {
  const copy: Ctx = { ...ctx, source };
  parents.set(copy, ctx);
  return copy;
}

const parents = new WeakMap<Ctx, Ctx>();

/** The ctx a copy was made from with asSource, if any. */
export function parentOf(ctx: Ctx): Ctx | undefined {
  return parents.get(ctx);
}
