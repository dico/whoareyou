// Pulse (the home server's dashboard) is told what only the app knows: whether mail goes
// out, whether the timed jobs work, whether there is room for pictures (health-checks.ts).
// Pulse's guide: https://pulse.krokenlab.no/api/docs/integrate.md («App events»).
//
// - The address and key come from PULSE_EVENTS_URL / PULSE_EVENTS_KEY when the server sets
//   them (Pulse's settings for the app), else from Systemadministrasjon → Overvåking.
// - A job sends every check every five minutes, also those that are fine, and says how
//   often, so Pulse notices when the app stops reporting. Never from a user's request.
// - The cause first (the database), so what follows from it is folded under it in Pulse.
// - Reaching Pulse may fail: the next run tries again. It never stops the app.
import { getSetting } from '../utils/settings.js';

export const PULSE_EVERY_MINUTES = 5;

export type PulseConfig = { url: string; key: string; from: 'env' | 'settings' };

export type Check = {
  key: string;
  /** What the check is, also when it is fine («Sende e-post»). */
  name: string;
  ok: boolean;
  severity?: 'info' | 'warning' | 'critical';
  /** What is wrong, when it is. */
  title?: string;
  /** The first line is the summary. No personal data: it goes out by e-mail and SMS. */
  message?: string;
  /** The key of the check this one follows from. */
  causedBy?: string;
};

export const PULSE_URL_SETTING = 'pulse_events_url';
export const PULSE_KEY_SETTING = 'pulse_events_key';

/** Where to send, or null when nothing is set up. */
export async function pulseConfig(): Promise<PulseConfig | null> {
  const envUrl = process.env.PULSE_EVENTS_URL?.trim();
  const envKey = process.env.PULSE_EVENTS_KEY?.trim();
  if (envUrl && envKey) return { url: envUrl, key: envKey, from: 'env' };
  const url = ((await getSetting(PULSE_URL_SETTING, '')) as string | null)?.trim() ?? '';
  const key = ((await getSetting(PULSE_KEY_SETTING, '')) as string | null)?.trim() ?? '';
  return url && key ? { url, key, from: 'settings' } : null;
}

/** The event Pulse gets for a check. */
export function eventOf(check: Check): Record<string, unknown> {
  const base = {
    key: check.key,
    name: check.name,
    expect_every_minutes: PULSE_EVERY_MINUTES
  };
  if (check.ok) return { ...base, status: 'resolved' };
  return {
    ...base,
    status: 'firing',
    severity: check.severity ?? 'warning',
    title: check.title ?? check.name,
    ...(check.message ? { message: check.message } : {}),
    ...(check.causedBy ? { caused_by: check.causedBy } : {})
  };
}

/** Causes first, so their consequences are folded under them. */
export function inOrder(checks: readonly Check[]): Check[] {
  return [...checks].sort((a, b) => Number(!!a.causedBy) - Number(!!b.causedBy));
}

export type SendResult = { sent: number; stopped: null | 'refused' | 'busy' | 'unreachable' };

type Fetch = typeof fetch;

/** Sends every check. 401/403 (the key) and 429 stop the run; the job tries again later. */
export async function sendChecks(
  cfg: PulseConfig,
  checks: readonly Check[],
  fetchFn: Fetch = fetch
): Promise<SendResult> {
  let sent = 0;
  for (const check of inOrder(checks)) {
    let res: Response;
    try {
      res = await fetchFn(cfg.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
        body: JSON.stringify(eventOf(check)),
        signal: AbortSignal.timeout(10_000)
      });
    } catch {
      return { sent, stopped: 'unreachable' };
    }
    if (res.status === 401 || res.status === 403) return { sent, stopped: 'refused' };
    if (res.status === 429) return { sent, stopped: 'busy' };
    if (res.status === 422) {
      console.error(`[pulse] Pulse refused the event ${check.key}: ${(await res.text()).slice(0, 200)}`);
      continue;
    }
    if (!res.ok) return { sent, stopped: 'unreachable' };
    sent++;
  }
  return { sent, stopped: null };
}

export type TestOutcome =
  | { ok: true; note: string | null }
  | { ok: false; reason: 'not_configured' | 'refused' | 'busy' | 'unreachable' };

/** One message marked «Test» through the app's notification rules in Pulse. */
export async function sendTest(cfg: PulseConfig | null, fetchFn: Fetch = fetch): Promise<TestOutcome> {
  if (!cfg) return { ok: false, reason: 'not_configured' };
  let res: Response;
  try {
    res = await fetchFn(`${cfg.url.replace(/\/+$/, '')}/test`, {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Test fra WhoareYou',
        message: 'Sendt fra Systemadministrasjon → Overvåking.',
        severity: 'info'
      }),
      signal: AbortSignal.timeout(10_000)
    });
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'refused' };
  if (res.status === 429) return { ok: false, reason: 'busy' };
  if (!res.ok) return { ok: false, reason: 'unreachable' };
  const body = (await res.json().catch(() => ({}))) as { note?: unknown };
  return { ok: true, note: typeof body.note === 'string' ? body.note : null };
}

/**
 * Before the app stops reporting (Overvåking → «Fjern»): each check once more, resolved and
 * no longer watched, so Pulse does not alert that the app went quiet. Best effort.
 */
export async function retireChecks(
  cfg: PulseConfig,
  checks: readonly Pick<Check, 'key' | 'name'>[],
  fetchFn: Fetch = fetch
): Promise<void> {
  for (const { key, name } of checks) {
    try {
      const res = await fetchFn(cfg.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ key, name, status: 'resolved', expect_every_minutes: 0 }),
        signal: AbortSignal.timeout(5_000)
      });
      if (!res.ok) return;
    } catch {
      return;
    }
  }
}
