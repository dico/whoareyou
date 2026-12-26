// Security alerts (checklist S-08 and S-12; docs/security-auth.md «Security alerts»): the
// household's admins, or the system admins for the installation, are told in the app (with
// push) and by e-mail, and Pulse sees which kinds fired (securityChecks).
//
// - What triggers them is events/subscribers/security-alerts.ts (the audit log, the login
//   limiter) and the `security.reads` job (the access log). The thresholds are here, in LIMITS.
// - At most one alert an hour per kind and target (raiseSecurityAlert): `security_alerts`
//   holds when each was last sent, so a restart doesn't send them again.
// - The one who did it is not told about their own action, unless they are the only admin
//   (then a stolen admin account still reaches its owner). The account a sign-in alert is
//   about is told too.
// - The words never hold a password, a token or a link with a secret: names, a token's name,
//   a country, an address, a count. Pulse gets no personal data at all.
import { db } from '../../db.js';
import { addressKey } from '../../http/client-ip.ts';
import { countryOf } from '../../platform/geoip.ts';
import { readersSince, type Reader } from '../../platform/access-log.ts';
import type { Check } from '../../platform/pulse.ts';
import { sendEmail } from '../../services/email.js';
import { homeCountries } from '../auth/audit-log.ts';
import { createSecurityNotification } from './service.ts';

export const ALERT_KINDS = [
  // S-08: what an attacker makes to come back
  'api_token',
  'new_admin',
  'invite',
  'permissions',
  'access_lists',
  // S-12: what looks wrong
  'new_country',
  'large_export',
  'many_reads',
  'failed_logins',
  'failed_logins_ip',
  'login_limited'
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const ALERT_EVERY_MS = 60 * 60 * 1000;

/** The thresholds, in one place. */
export const LIMITS = {
  /** Failed sign-ins against one e-mail address in an hour; 10 also locks it (utils/login-guard.js). */
  failedPerAccount: 10,
  /** Failed sign-ins from one IP address in an hour. */
  failedPerIp: 20,
  /** Successful reads (GET) by one account, AI key or portal guest in an hour, from the access log. */
  readsPerHour: 1000
} as const;

export type Words = Record<string, string | number>;

export type SecurityAlert = {
  kind: AlertKind;
  /** What it is about, for the throttle: «user:7», «ip:203.0.113.9». */
  target: string;
  /** The household whose admins are told; null: the system admins. */
  tenantId: number | null;
  /** The words of the message. Never a password, token or link. */
  params: Words;
  /** Who did it: not told, unless they are the only admin. */
  actorUserId?: number | null;
  /** The account it is about (a sign-in): told too, on their own Sikkerhet page. */
  accountUserId?: number | null;
};

// ---- Texts ----

type Lang = 'nb' | 'en';

const regionNames = { nb: new Intl.DisplayNames(['nb'], { type: 'region' }), en: new Intl.DisplayNames(['en'], { type: 'region' }) };
function country(code: string | number | undefined, lang: Lang): string {
  const c = String(code ?? '');
  try {
    return /^[A-Z]{2}$/.test(c) ? (regionNames[lang].of(c) ?? c) : c;
  } catch {
    return c;
  }
}

const s = (v: string | number | undefined) => String(v ?? '');

/** Who made the reads (many_reads): an account by name, a portal guest, or an AI key (no `by`: older alerts). */
function readerWords(p: Words, lang: Lang): string {
  if (p.by === 'account') return s(p.who);
  if (p.by === 'guest') return lang === 'nb' ? `Portalgjesten ${s(p.who)}` : `The portal guest ${s(p.who)}`;
  return lang === 'nb' ? `AI-nøkkelen «${s(p.who)}»` : `The AI key “${s(p.who)}”`;
}

const TEXTS: Record<Lang, Record<AlertKind, (p: Words) => string>> = {
  nb: {
    api_token: (p) => `${s(p.who)} lagde en ny AI-nøkkel: «${s(p.name)}».`,
    new_admin: (p) => `${s(p.who)} gjorde ${s(p.target)} til administrator.`,
    invite: (p) => `${s(p.who)} inviterte ${s(p.target)} til husstanden.`,
    permissions: (p) => `${s(p.who)} endret hva rollene i husstanden har lov til.`,
    access_lists: (p) => `${s(p.who)} endret hvilke IP-adresser og land som slipper inn i appen.`,
    new_country: (p) =>
      `${s(p.target)} logget inn fra ${country(p.country, 'nb')} (${s(p.ip)}), et land kontoen ikke har brukt før.`,
    large_export: (p) => `${s(p.who)} lastet ned alle husstandens data${p.full ? ', med bilder' : ''}.`,
    many_reads: (p) => `${readerWords(p, 'nb')} gjorde ${s(p.count)} oppslag den siste timen.`,
    failed_logins: (p) =>
      `${s(p.count)} feilede innlogginger for ${s(p.target)} den siste timen. Etter ti feil passord tar adressen ikke passord på 15 minutter.`,
    failed_logins_ip: (p) => `${s(p.count)} feilede innlogginger fra ${s(p.ip)} den siste timen.`,
    login_limited: (p) => `${s(p.ip)} ble stoppet etter over 20 innloggingsforsøk på 15 minutter.`
  },
  en: {
    api_token: (p) => `${s(p.who)} made a new AI key: “${s(p.name)}”.`,
    new_admin: (p) => `${s(p.who)} made ${s(p.target)} an administrator.`,
    invite: (p) => `${s(p.who)} invited ${s(p.target)} to the household.`,
    permissions: (p) => `${s(p.who)} changed what the household's roles may do.`,
    access_lists: (p) => `${s(p.who)} changed which IP addresses and countries may reach the app.`,
    new_country: (p) =>
      `${s(p.target)} signed in from ${country(p.country, 'en')} (${s(p.ip)}), a country the account has not used before.`,
    large_export: (p) => `${s(p.who)} downloaded all of the household's data${p.full ? ', with pictures' : ''}.`,
    many_reads: (p) => `${readerWords(p, 'en')} made ${s(p.count)} requests in the last hour.`,
    failed_logins: (p) =>
      `${s(p.count)} failed sign-ins for ${s(p.target)} in the last hour. After ten wrong passwords the address takes no password for 15 minutes.`,
    failed_logins_ip: (p) => `${s(p.count)} failed sign-ins from ${s(p.ip)} in the last hour.`,
    login_limited: (p) => `${s(p.ip)} was stopped after more than 20 sign-in attempts in 15 minutes.`
  }
};

const SUBJECT: Record<Lang, string> = { nb: 'Sikkerhetsvarsel fra WhoareYou', en: 'Security alert from WhoareYou' };

/** Where to look, in words (the e-mail has no link). */
const WHERE: Record<Lang, Record<'household' | 'system' | 'own', string>> = {
  nb: {
    household: 'Var det ikke meningen, se Innstillinger → Husstand → Sikkerhet i appen.',
    system: 'Var det ikke meningen, se Innstillinger → Systemadministrasjon → Logg i appen.',
    own: 'Var det ikke deg, bytt passord og se Innstillinger → Sikkerhet i appen.'
  },
  en: {
    household: 'If this was not meant to happen, see Settings → Household → Security in the app.',
    system: 'If this was not meant to happen, see Settings → System administration → Log in the app.',
    own: 'If this was not you, change your password and see Settings → Security in the app.'
  }
};

const LINKS = {
  household: '/settings/household/security',
  system: '/settings/system?tab=log',
  own: '/settings/security'
} as const;

/** The alert in words, for push and e-mail (the app words it itself, from the same params). */
export function alertText(kind: AlertKind, params: Words, lang: Lang = 'nb'): string {
  return TEXTS[lang][kind](params);
}

// ---- Who is told ----

/** The household's active admins: by their home role, or their membership's elsewhere. */
async function householdAdmins(tenantId: number): Promise<number[]> {
  const home = (await db('users').where({ tenant_id: tenantId, role: 'admin', is_active: true }).select('id')) as {
    id: number;
  }[];
  const away = (await db('tenant_members')
    .join('users', 'users.id', 'tenant_members.user_id')
    .where('tenant_members.tenant_id', tenantId)
    .whereRaw('users.tenant_id <> tenant_members.tenant_id')
    .where('tenant_members.role', 'admin')
    .where('users.is_active', true)
    .select('users.id')) as { id: number }[];
  return [...new Set([...home, ...away].map((r) => r.id))];
}

async function systemAdmins(): Promise<number[]> {
  const rows = (await db('users').where({ is_system_admin: true, is_active: true }).select('id')) as { id: number }[];
  return rows.map((r) => r.id);
}

/** «Kari Nordmann», or the e-mail when there is no name. */
export async function userName(userId: number | null | undefined): Promise<string> {
  if (!userId) return '?';
  const u = (await db('users').where({ id: userId }).first('first_name', 'last_name', 'email')) as
    | { first_name: string | null; last_name: string | null; email: string | null }
    | undefined;
  if (!u) return '?';
  return [u.first_name, u.last_name].filter(Boolean).join(' ') || u.email || '?';
}

// ---- Throttle ----

/** Sent in this process, so a flood doesn't ask the database each time. */
const recent = new Map<string, number>();

/** For tests: forget what this process sent. */
export function resetSecurityAlertMemory(): void {
  recent.clear();
}

/** Takes the slot for this kind and target, or false when one was sent in the last hour. */
async function claim(kind: AlertKind, target: string, tenantId: number | null, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - ALERT_EVERY_MS);
  const updated = await db('security_alerts')
    .where({ kind, target })
    .where('last_sent_at', '<=', since)
    .update({ last_sent_at: now, count: db.raw('count + 1') });
  if (updated) return true;
  try {
    await db('security_alerts').insert({ kind, target, tenant_id: tenantId, last_sent_at: now, created_at: now });
    return true;
  } catch (err) {
    if ((err as { code?: string }).code === 'ER_DUP_ENTRY') return false;
    throw err;
  }
}

/**
 * Tells whoever should hear it, at most once an hour per kind and target. Never throws into
 * the caller's work; returns whether it was sent.
 */
export async function raiseSecurityAlert(alert: SecurityAlert, now = new Date()): Promise<boolean> {
  const target = `${alert.tenantId ?? 'system'}:${alert.target}`.slice(0, 191);
  const memo = `${alert.kind}|${target}`;
  const last = recent.get(memo);
  if (last !== undefined && now.getTime() - last < ALERT_EVERY_MS) return false;
  if (!(await claim(alert.kind, target, alert.tenantId, now))) return false;
  if (recent.size > 5_000) recent.clear();
  recent.set(memo, now.getTime());
  await deliver(alert);
  return true;
}

async function deliver(alert: SecurityAlert): Promise<void> {
  const scope = alert.tenantId === null ? 'system' : 'household';
  const admins = alert.tenantId === null ? await systemAdmins() : await householdAdmins(alert.tenantId);
  const told = admins.length > 1 && alert.actorUserId ? admins.filter((id) => id !== alert.actorUserId) : admins;
  const why = new Map<number, 'household' | 'system' | 'own'>(told.map((id) => [id, scope]));
  if (alert.accountUserId && !why.has(alert.accountUserId)) why.set(alert.accountUserId, 'own');
  if (!why.size) return;
  const users = (await db('users')
    .whereIn('id', [...why.keys()])
    .where('is_active', true)
    .select('id', 'tenant_id', 'email', 'first_name', 'language')) as {
    id: number;
    tenant_id: number;
    email: string | null;
    first_name: string | null;
    language: string | null;
  }[];
  for (const u of users) {
    const lang: Lang = u.language === 'en' ? 'en' : 'nb';
    const where = why.get(u.id) ?? scope;
    const body = alertText(alert.kind, alert.params, lang);
    try {
      await createSecurityNotification(
        u.id,
        alert.tenantId ?? u.tenant_id,
        { kind: alert.kind, params: alert.params, link: LINKS[where] },
        { title: SUBJECT[lang], body }
      );
    } catch (err) {
      console.error(`[security-alerts] ${alert.kind}: no notification for user ${u.id}:`, err);
    }
    if (u.email) {
      const hello = lang === 'en' ? `Hi ${u.first_name ?? ''},` : `Hei ${u.first_name ?? ''},`;
      void (sendEmail({
        to: u.email,
        subject: SUBJECT[lang],
        text: `${hello.replace(' ,', ',')}\n\n${body}\n\n${WHERE[lang][where]}`,
        html: undefined,
        attachments: undefined
      }) as Promise<boolean>).catch((err: unknown) =>
        console.error(`[security-alerts] ${alert.kind}: e-mail failed:`, err instanceof Error ? err.message : err)
      );
    }
  }
}

// ---- Counting failed sign-ins (in memory, like utils/login-guard.js) ----

const failed = { account: new Map<string, number[]>(), ip: new Map<string, number[]>() };

/** Adds one attempt and returns how many there were in the last hour. */
function count(map: Map<string, number[]>, key: string, now: number): number {
  const kept = (map.get(key) ?? []).filter((t) => now - t < ALERT_EVERY_MS);
  kept.push(now);
  if (map.size > 10_000) map.clear();
  map.set(key, kept);
  return kept.length;
}

/** For tests: forget the counts. */
export function resetFailedLoginCounts(): void {
  failed.account.clear();
  failed.ip.clear();
}

/**
 * One failed sign-in (a login.fail in the audit log). At LIMITS.failedPerAccount against one
 * e-mail address (or account), its household's admins and the account are told; with no
 * account, the system admins. At LIMITS.failedPerIp from one address, the system admins.
 */
export async function noteFailedLogin(
  attempt: {
    email: string | null;
    userId: number | null;
    tenantId: number | null;
    ip: string | null;
    /** A portal guest's sign-in: the guest, when the address has one. */
    guestId?: number | null;
  },
  now = new Date()
): Promise<void> {
  const t = now.getTime();
  // By the account when there is one: MySQL finds it by more spellings than one.
  const owner = attempt.userId ? `user:${attempt.userId}` : attempt.guestId ? `guest:${attempt.guestId}` : null;
  const key = owner ?? (attempt.email ? `email:${attempt.email.toLowerCase()}` : null);
  if (key) {
    const n = count(failed.account, key, t);
    if (n >= LIMITS.failedPerAccount) {
      const target = attempt.userId ? await userName(attempt.userId) : (attempt.email ?? '?');
      await raiseSecurityAlert(
        {
          kind: 'failed_logins',
          target: key,
          tenantId: owner ? attempt.tenantId : null,
          params: { target, count: n },
          accountUserId: attempt.userId
        },
        now
      );
    }
  }
  if (attempt.ip) {
    const n = count(failed.ip, addressKey(attempt.ip), t);
    if (n >= LIMITS.failedPerIp) {
      await raiseSecurityAlert(
        { kind: 'failed_logins_ip', target: `ip:${addressKey(attempt.ip)}`, tenantId: null, params: { ip: attempt.ip, count: n } },
        now
      );
    }
  }
}

// ---- A new country ----

/**
 * A sign-in (login.success, audit row `id`) from a country the account has not signed in from
 * before. Not for the local network or an unknown country, and not for an account's first
 * sign-in (nothing to compare with). Earlier sign-ins on the local network count as the home
 * countries (the country whitelist, else Norway), so the first sign-in from a phone at home
 * is not news.
 */
export async function alertNewCountry(
  signIn: { id: number; userId: number | null; tenantId: number | null; ip: string | null },
  now = new Date()
): Promise<boolean> {
  if (!signIn.userId || !signIn.tenantId) return false;
  const code = countryOf(signIn.ip);
  if (!code || code === 'LOCAL') return false;
  const before = (await db('audit_log')
    .where({ user_id: signIn.userId, action: 'login.success' })
    .where('id', '<', signIn.id)
    .whereNotNull('ip_address')
    .distinct('ip_address')
    .limit(1000)) as { ip_address: string }[];
  if (!before.length) return false;
  const known = new Set<string>();
  let local = false;
  for (const { ip_address } of before) {
    const c = countryOf(ip_address);
    if (c === 'LOCAL') local = true;
    else if (c) known.add(c);
  }
  if (local) for (const home of await homeCountries()) known.add(home);
  if (known.has(code)) return false;
  return raiseSecurityAlert(
    {
      kind: 'new_country',
      target: `user:${signIn.userId}:${code}`,
      tenantId: signIn.tenantId,
      params: { target: await userName(signIn.userId), country: code, ip: signIn.ip ?? '' },
      accountUserId: signIn.userId
    },
    now
  );
}

// ---- Many reads ----

/** Who made the reads, for the alert: the target, the name in the words, and whose account. */
async function readerOf(
  reader: Reader
): Promise<{ target: string; who: string; by: 'token' | 'account' | 'guest'; userId: number | null }> {
  if ('tokenId' in reader) {
    const token = (await db('api_tokens').where({ id: reader.tokenId }).first('name', 'user_id')) as
      | { name: string; user_id: number }
      | undefined;
    return { target: `token:${reader.tokenId}`, who: token?.name ?? '?', by: 'token', userId: token?.user_id ?? null };
  }
  if ('userId' in reader) {
    return { target: `user:${reader.userId}`, who: await userName(reader.userId), by: 'account', userId: reader.userId };
  }
  const guest = (await db('portal_guests').where({ id: reader.guestId }).first('display_name')) as
    | { display_name: string | null }
    | undefined;
  return { target: `guest:${reader.guestId}`, who: guest?.display_name || '?', by: 'guest', userId: null };
}

/**
 * The `security.reads` job: an account, an AI key or a portal guest that made more than
 * LIMITS.readsPerHour successful reads in the last hour, counted in the access log
 * (readersSince in platform/access-log.ts; an AI key's calls count for the key, not again
 * for its owner). The household's admins are told, and the account (the key's owner).
 */
export async function alertManyReads(now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - ALERT_EVERY_MS);
  const readers = (await readersSince(since)).filter((r) => r.tenantId !== null && r.requests > LIMITS.readsPerHour);
  let sent = 0;
  for (const r of readers) {
    const who = await readerOf(r.reader);
    const raised = await raiseSecurityAlert(
      {
        kind: 'many_reads',
        target: who.target,
        tenantId: r.tenantId,
        params: { who: who.who, by: who.by, count: r.requests },
        accountUserId: who.userId
      },
      now
    );
    if (raised) sent++;
  }
  return sent;
}

// ---- Pulse ----

/** Names and titles Pulse shows. No personal data: it goes out by e-mail and SMS. */
const PULSE: Record<AlertKind, { name: string; title: string }> = {
  api_token: { name: 'Varsel: ny AI-nøkkel', title: 'Ny AI-nøkkel i en husstand' },
  new_admin: { name: 'Varsel: ny administrator', title: 'Ny administrator i en husstand' },
  invite: { name: 'Varsel: nytt medlem invitert', title: 'Nytt medlem invitert til en husstand' },
  permissions: { name: 'Varsel: roller endret', title: 'Rollene i en husstand er endret' },
  access_lists: { name: 'Varsel: IP- og landslister', title: 'IP- og landslistene er endret' },
  new_country: { name: 'Varsel: innlogging fra nytt land', title: 'Innlogging fra et land kontoen ikke har brukt før' },
  large_export: { name: 'Varsel: hele husstanden lastet ned', title: 'Alle data i en husstand er lastet ned' },
  many_reads: { name: 'Varsel: mange oppslag', title: 'En konto, AI-nøkkel eller portalgjest gjorde uvanlig mange oppslag' },
  failed_logins: { name: 'Varsel: feil passord for en konto', title: 'Mange feilede innlogginger mot én konto' },
  failed_logins_ip: { name: 'Varsel: feilede innlogginger fra én adresse', title: 'Mange feilede innlogginger fra én adresse' },
  login_limited: { name: 'Varsel: innloggingsgrensen nådd', title: 'En adresse ble stoppet av innloggingsgrensen' }
};

/**
 * One check per kind for Pulse (platform/health-checks.ts): firing while an alert of that
 * kind was sent in the last hour, with how many, and resolved an hour after the last.
 */
export async function securityChecks(now = new Date()): Promise<Check[]> {
  const rows = (await db('security_alerts')
    .where('last_sent_at', '>', new Date(now.getTime() - ALERT_EVERY_MS))
    .groupBy('kind')
    .select('kind', db.raw('COUNT(*) as n'))) as { kind: string; n: number | string }[];
  const fired = new Map(rows.map((r) => [r.kind, Number(r.n)]));
  return ALERT_KINDS.map((kind): Check => {
    const key = `security.${kind}`;
    const n = fired.get(kind) ?? 0;
    if (!n) return { key, name: PULSE[kind].name, ok: true };
    return {
      key,
      name: PULSE[kind].name,
      ok: false,
      severity: 'warning',
      title: PULSE[kind].title,
      message: `${n} varsel${n === 1 ? '' : 'er'} den siste timen, sendt til administratorene i appen og på e-post.\nHvem og hva står der, og i Systemadministrasjon → Logg.`
    };
  });
}
