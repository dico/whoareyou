// Who may create a new household with POST /api/auth/register. Only those in the
// household sign in (outside the public pages), so the way in is an invitation from
// an admin of the household (domain/auth/members.ts). Open registration is a system
// admin's switch and is off unless it has been turned on; the very first user of a
// fresh install may always register, or nobody could.
import { db } from '../../db.js';
import { getSetting } from '../../utils/settings.js';

export const REGISTRATION_SETTING = 'registration_enabled';

/** The system admin's switch: off when it has never been set. */
export async function registrationSwitch(): Promise<boolean> {
  return (await getSetting(REGISTRATION_SETTING)) === 'true';
}

/** Whether there are no users yet (a fresh install). */
export async function isFreshInstall(): Promise<boolean> {
  const row = (await db('users').count('id as count').first()) as { count: number | string } | undefined;
  return Number(row?.count ?? 0) === 0;
}

/** Whether someone may register now: the first user, or anyone when the switch is on. */
export async function registrationOpen(): Promise<boolean> {
  return (await isFreshInstall()) || (await registrationSwitch());
}
