// What the app checks about itself, for Pulse (pulse.ts) and Systemadministrasjon →
// Overvåking. Each thing that can break on its own has its own key, and the keys stay the
// same (Pulse's notification rules pick them):
//
// - database: whether it answers. Everything else follows from it while it does not.
// - mail: whether the last e-mail went out (only when SMTP is set up). Sign-in codes, new
//   passwords and notifications go by e-mail.
// - job.<name>: whether the timed job's last run worked (jobs.ts).
// - storage: room left on the disk the pictures are stored on.
// - geoip: the local country database (geoip.ts), missing while a country whitelist is set,
//   or too old.
// - Those added with addChecks: security.<kind>, whether a security alert of that kind went
//   out in the last hour (domain/notifications/security-alerts.ts).
//
// Texts are in Norwegian (the family reads them in Pulse) and never name a person.
import { statfs } from 'node:fs/promises';
import { config } from '../config/index.js';
import { db } from '../db.js';
import { getSmtpConfig, mailHealth } from '../services/email.js';
import { getSetting } from '../utils/settings.js';
import { geoDbInfo } from './geoip.ts';
import { pulseConfig, PULSE_EVERY_MINUTES, sendChecks, type Check, type SendResult } from './pulse.ts';
import type { Job, JobStatus } from './scheduler.ts';

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Names people read in Pulse. A job without one shows its key. */
const JOB_NAMES: Record<string, string> = {
  'sessions.cleanup': 'Rydde utløpte innlogginger',
  'exports.cleanup': 'Rydde gamle eksportfiler',
  notifications: 'Varsler og e-postsammendrag',
  'geoip.update': 'Hente landsdatabasen',
  'security.reads': 'Varsel om mange oppslag'
};

const when = (d: Date) =>
  d.toLocaleString('nb-NO', {
    timeZone: 'Europe/Oslo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });

const size = (bytes: number) =>
  bytes >= GB ? `${(bytes / GB).toFixed(1).replace('.', ',')} GB` : `${Math.round(bytes / MB)} MB`;

const every = (ms: number) =>
  ms >= 3_600_000 && ms % 3_600_000 === 0
    ? ms === 3_600_000
      ? 'hver time'
      : `hver ${ms / 3_600_000}. time`
    : `hvert ${Math.round(ms / 60_000)}. minutt`;

async function databaseCheck(): Promise<Check> {
  const name = 'Databasen';
  try {
    await Promise.race([
      db.raw('SELECT 1'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5_000))
    ]);
    return { key: 'database', name, ok: true };
  } catch {
    return {
      key: 'database',
      name,
      ok: false,
      severity: 'critical',
      title: 'Får ikke kontakt med databasen',
      message: `Ingen kan logge inn eller se noe i appen.\nSjekket ${when(new Date())}.`
    };
  }
}

async function mailCheck(dbDown: boolean): Promise<Check | null> {
  const name = 'Sende e-post';
  const health = mailHealth();
  const tried = health.lastOkAt || health.lastFailAt;
  if (dbDown ? !tried : !(await getSmtpConfig())) return null;
  if (health.failures === 0 || !health.lastFailAt) return { key: 'mail', name, ok: true };
  const since = health.lastOkAt ? ` Siste som kom fram: ${when(health.lastOkAt)}.` : '';
  return {
    key: 'mail',
    name,
    ok: false,
    severity: 'critical',
    title: 'E-post fra appen kommer ikke fram',
    message:
      `${health.failures} e-post${health.failures === 1 ? '' : 'er'} feilet, sist ${when(health.lastFailAt)}` +
      `${health.lastCode ? ` (${health.lastCode})` : ''}.${since}\n` +
      'Innloggingskoder, nye passord og varsler kommer ikke fram. Sjekk e-postoppsettet under Systemadministrasjon.',
    ...(dbDown ? { causedBy: 'database' } : {})
  };
}

function jobCheck(job: Job, status: JobStatus | undefined, dbDown: boolean): Check {
  const name = JOB_NAMES[job.name] ?? job.name;
  const key = `job.${job.name}`;
  if (!status?.lastError || !status.lastStartedAt) return { key, name, ok: true };
  return {
    key,
    name,
    ok: false,
    severity: 'warning',
    title: `«${name}» feilet`,
    message: `Sist kjørt ${when(status.lastStartedAt)}, og feilet. Prøver igjen ${every(job.everyMs)}.\nFeilen står i appens logg.`,
    ...(dbDown ? { causedBy: 'database' } : {})
  };
}

async function storageCheck(dir: string): Promise<Check | null> {
  const name = 'Plass til bilder';
  let free: number;
  let total: number;
  try {
    const fs = await statfs(dir);
    free = fs.bavail * fs.bsize;
    total = fs.blocks * fs.bsize;
  } catch {
    return null;
  }
  const low = free < 2 * GB || free < total * 0.05;
  if (!low) return { key: 'storage', name, ok: true };
  return {
    key: 'storage',
    name,
    ok: false,
    severity: free < 500 * MB ? 'critical' : 'warning',
    title: 'Lite plass til bilder',
    message: `${size(free)} ledig av ${size(total)} på disken bildene lagres på.\nNår den er full, kan ingen laste opp bilder.`
  };
}

/**
 * The country database (geoip.ts): critical when a country whitelist is set and there is none
 * (everyone outside the local network is refused), a warning when it is over two months old
 * (the monthly download has stopped working).
 */
async function geoCheck(dbDown: boolean, now = new Date()): Promise<Check> {
  const name = 'Landsdatabasen';
  const { ready, built } = geoDbInfo();
  if (!ready) {
    const countries = dbDown ? '' : (((await getSetting('login_country_whitelist', '')) as string | null) ?? '');
    if (!countries.trim()) return { key: 'geoip', name, ok: true };
    return {
      key: 'geoip',
      name,
      ok: false,
      severity: 'critical',
      title: 'Landsdatabasen mangler',
      message:
        'Bare tillatte land slipper inn, men serveren vet ikke hvor noen adresse er, så alle utenfor det lokale nettet avvises.\n' +
        'Den hentes fra download.db-ip.com hver dag; se appens logg.'
    };
  }
  if (built && now.getTime() - built.getTime() > 62 * 24 * 3_600_000) {
    return {
      key: 'geoip',
      name,
      ok: false,
      severity: 'warning',
      title: 'Landsdatabasen er gammel',
      message: `Den er fra ${when(built)}, og skulle vært hentet på nytt hver måned.\nSe «Hente landsdatabasen» i appens logg.`
    };
  }
  return { key: 'geoip', name, ok: true };
}

/** Checks the domain adds (the security alerts), so this file needs no domain imports. */
const extraChecks: (() => Promise<Check[]>)[] = [];
export function addChecks(source: () => Promise<Check[]>): void {
  extraChecks.push(source);
}

/** Every check, causes first. */
export async function collectChecks(
  jobs: readonly Job[],
  status: Record<string, JobStatus>,
  uploadsDir: string = config.uploads.dir
): Promise<Check[]> {
  const database = await databaseCheck();
  const dbDown = !database.ok;
  const checks: Check[] = [database];
  const mail = await mailCheck(dbDown).catch(() => null);
  if (mail) checks.push(mail);
  for (const job of jobs) checks.push(jobCheck(job, status[job.name], dbDown));
  const storage = await storageCheck(uploadsDir);
  if (storage) checks.push(storage);
  checks.push(await geoCheck(dbDown).catch((): Check => ({ key: 'geoip', name: 'Landsdatabasen', ok: true })));
  // Without the database, these can't be read; they come again on the next run.
  if (!dbDown) for (const source of extraChecks) checks.push(...(await source().catch(() => [])));
  return checks;
}

let view: { jobs: readonly Job[]; status: () => Record<string, JobStatus> } | null = null;

/** The checks as they are now (Overvåking). Only looks: sending is the job's. */
export function checksNow(): Promise<Check[]> {
  return collectChecks(view?.jobs ?? [], view?.status() ?? {});
}

export type PulseReport = { at: Date; sent: number; stopped: SendResult['stopped'] };
let lastReport: PulseReport | null = null;

/** How the last run went (Overvåking shows it). */
export function lastPulseReport(): PulseReport | null {
  return lastReport;
}

/**
 * The job that tells Pulse, every five minutes, when it is set up. `status` is the
 * scheduler's (index.js), for the other jobs.
 */
export function pulseJob(jobs: readonly Job[], status: () => Record<string, JobStatus>): Job {
  view = { jobs, status };
  return {
    name: 'pulse',
    everyMs: PULSE_EVERY_MINUTES * 60_000,
    quiet: true,
    run: async () => {
      const cfg = await pulseConfig().catch(() => null);
      if (!cfg) return;
      const result = await sendChecks(cfg, await collectChecks(jobs, status()));
      if (result.stopped && result.stopped !== lastReport?.stopped) {
        console.warn(
          result.stopped === 'refused'
            ? '[pulse] Pulse refused the key: make a new one in Pulse (the app\'s page → App events)'
            : `[pulse] could not reach Pulse (${result.stopped}); trying again in ${PULSE_EVERY_MINUTES} minutes`
        );
      }
      lastReport = { at: new Date(), ...result };
    }
  };
}
