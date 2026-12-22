// Where an info screen may be shown from (docs/security-public.md «Signage»): the screen's own
// address list, else its country list, by the very rule of the system's IP and country
// whitelists (utils/ip.js decideAccess). So an address list, when set, decides alone; under a
// country list the local network always passes and an address whose country is unknown (no
// country database, or not in it) is refused. Both empty: from anywhere.
import { countryOf } from '../../platform/geoip.ts';
import { decideAccess } from '../../utils/ip.js';

type Places = { allowed_ips: string | null; allowed_countries: string | null };

/** Whether `ip` may fetch the screen's feed and pictures, and if not, why (for the audit log). */
export async function screenAllows(screen: Places, ip: string): Promise<{ allowed: boolean; reason?: string }> {
  return (await decideAccess(
    ip,
    { ipWhitelist: screen.allowed_ips ?? '', countryWhitelist: screen.allowed_countries ?? '' },
    countryOf
  )) as { allowed: boolean; reason?: string };
}
