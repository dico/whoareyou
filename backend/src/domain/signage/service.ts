// Infoskjerm: the only code that writes signage_screens (domain/ownership.ts). A screen shows
// the posts about chosen people on a TV through a secret link; the link's hash is what the
// feed looks up. v1's routes (routes/signage.js) read and call here, cleaning the settings as
// they always have: a value it does not know falls back to the default (but a bad address or
// country list is refused). Only the household's admins manage screens (requireAdmin). Changes
// reach the family's other screens through 'signage.changed'; the feed's «last seen» sends
// nothing.
import crypto from 'node:crypto';
import { db } from '../../db.js';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requireAdmin } from '../auth/household.ts';
import { checkCountries, tidyRanges } from '../auth/system-settings.ts';
import type { MemberCtx } from '../contacts/access.ts';

type Body = Record<string, unknown>;

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** A new secret for a screen's link, and the hash that is looked up. */
function newToken() {
  const token = crypto.randomBytes(48).toString('base64url');
  return { token, token_hash: hashToken(token) };
}

const int = (value: unknown) => parseInt(String(value));
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * The settings in a request. A new screen (`partial` false) gets v1's defaults for what is
 * missing: names and dates on, the rest off. A change has only what was sent.
 */
function settingsFrom(body: Body, partial: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const sent = (key: string) => !partial || body[key] !== undefined;
  if (sent('visibility_filter')) {
    out.visibility_filter = body.visibility_filter === 'shared_family' ? 'shared_family' : 'shared';
  }
  if (sent('days_back')) {
    const days = body.days_back;
    out.days_back = typeof days === 'number' && Number.isFinite(days) ? Math.max(0, days) || null : null;
  }
  if (sent('display_mode')) out.display_mode = body.display_mode === 'feed' ? 'feed' : 'slideshow';
  if (sent('slide_interval')) out.slide_interval = clamp(int(body.slide_interval) || 15, 5, 120);
  for (const key of ['show_body', 'show_reactions', 'show_comments', 'shuffle', 'include_sensitive']) {
    if (sent(key)) out[key] = Boolean(body[key]);
  }
  // On unless turned off, for a new screen
  for (const key of ['show_contact_name', 'show_date']) {
    if (sent(key)) out[key] = partial ? Boolean(body[key]) : body[key] !== false;
  }
  if (sent('max_posts')) out.max_posts = clamp(int(body.max_posts) || 3, 1, 6);
  if (sent('feed_layout')) out.feed_layout = body.feed_layout === 'vertical' ? 'vertical' : 'horizontal';
  if (sent('multi_image')) {
    const multi = body.multi_image;
    out.multi_image = multi === 'collage' || multi === 'first' || multi === 'rotate' ? multi : 'rotate';
  }
  if (sent('image_fit')) out.image_fit = body.image_fit === 'cover' ? 'cover' : 'contain';
  // Where it may be shown from: the same lists, checked the same way, as the system's IP and
  // country whitelists. Empty or missing: from anywhere.
  if (sent('allowed_ips')) out.allowed_ips = placeList(body.allowed_ips, 'allowed_ips', tidyRanges);
  if (sent('allowed_countries')) {
    out.allowed_countries = placeList(body.allowed_countries, 'allowed_countries', checkCountries);
  }
  return out;
}

/** A comma-separated list, tidied by `check`; null when empty. Anything else is refused. */
function placeList(value: unknown, field: string, check: (value: string, field: string) => string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > 1000) {
    const message = 'Must be a comma-separated list of at most 1000 characters';
    throw new ValidationError(message, { [field]: message });
  }
  return check(value, field) || null;
}

/** The people on a screen: all in the family and not deleted, or a 404. */
async function checkPeople(ctx: MemberCtx, uuids: unknown[]): Promise<string> {
  const found = (await db('contacts')
    .where({ tenant_id: ctx.tenantId })
    .whereNull('deleted_at')
    .whereIn('uuid', uuids as string[])
    .pluck('uuid')) as string[];
  if (found.length !== uuids.length) throw new AppError('One or more contacts not found', 404);
  return JSON.stringify(uuids);
}

async function findScreen(ctx: MemberCtx, uuid: string): Promise<{ id: number; uuid: string }> {
  const row = (await db('signage_screens')
    .where({ uuid, tenant_id: ctx.tenantId })
    .first('id', 'uuid')) as { id: number; uuid: string } | undefined;
  if (!row) throw new NotFoundError('Screen not found');
  return row;
}

/** POST /api/signage: a new screen, with its link. Returns its id. */
export async function createScreen(anyCtx: Ctx, body: Body): Promise<number> {
  const ctx = await requireAdmin(anyCtx);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new AppError('Name is required', 400);
  const people = body.contact_uuids;
  if (!Array.isArray(people) || !people.length) {
    throw new AppError('At least one contact is required', 400);
  }
  const contact_uuids = await checkPeople(ctx, people);
  const uuid = crypto.randomUUID();
  return withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('signage_screens').insert({
      uuid,
      tenant_id: ctx.tenantId,
      name: name.slice(0, 255),
      ...newToken(),
      contact_uuids,
      ...settingsFrom(body, false)
    })) as [number];
    emit('signage.changed', { uuid });
    return id;
  });
}

/** PATCH /api/signage/:uuid: what is sent changes (an empty name or people list is ignored). */
export async function updateScreen(anyCtx: Ctx, uuid: string, body: Body): Promise<number> {
  const ctx = await requireAdmin(anyCtx);
  const screen = await findScreen(ctx, uuid);
  const updates: Record<string, unknown> = settingsFrom(body, true);
  if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 255);
  if (Array.isArray(body.contact_uuids) && body.contact_uuids.length) {
    updates.contact_uuids = await checkPeople(ctx, body.contact_uuids);
  }
  if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
  if (!Object.keys(updates).length) return screen.id;
  return withTx(ctx, async (tx, emit) => {
    await tx('signage_screens')
      .where({ id: screen.id })
      .update({ ...updates, updated_at: tx.fn.now() });
    emit('signage.changed', { uuid });
    return screen.id;
  });
}

/** DELETE /api/signage/:uuid: the link stops working at once. */
export async function deleteScreen(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const screen = await findScreen(ctx, uuid);
  await withTx(ctx, async (tx, emit) => {
    await tx('signage_screens').where({ id: screen.id }).delete();
    emit('signage.changed', { uuid });
  });
}

/** POST /api/signage/:uuid/regenerate-token: a new link; the old one stops working. */
export async function newScreenToken(anyCtx: Ctx, uuid: string): Promise<string> {
  const ctx = await requireAdmin(anyCtx);
  const screen = await findScreen(ctx, uuid);
  const fresh = newToken();
  await withTx(ctx, async (tx, emit) => {
    await tx('signage_screens')
      .where({ id: screen.id })
      .update({ ...fresh, updated_at: tx.fn.now() });
    emit('signage.changed', { uuid });
  });
  return fresh.token;
}

/** The screen fetched its posts (shown as «Sist vist»). Nobody is told. */
export async function markScreenSeen(id: number): Promise<void> {
  await db('signage_screens').where({ id }).update({ last_accessed_at: db.fn.now() });
}
