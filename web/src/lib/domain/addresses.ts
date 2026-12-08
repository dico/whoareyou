// Words on the address page (/addresses/<id>): when someone lived there, and the line under
// the street. Pure, so it can be tested without the page.
import type { AddressDetail, AddressStay } from '#contracts';
import { t } from '#lib/i18n/i18n.svelte.ts';
import { formatMonthYear, parseDay } from '#lib/ui/format.ts';

const month = (day: string) => formatMonthYear(parseDay(day));

/**
 * Under a name: «Siden mars 2020» for one who lives there, «Mars 2015 – juni 2019» or
 * «Til juni 2019» for one who lived there. Without dates, their label («Hytte»), if any.
 */
export function stayText(
  stay: Pick<AddressStay, 'moved_in_at' | 'moved_out_at' | 'label'>
): string {
  const { moved_in_at: from, moved_out_at: to } = stay;
  if (to && from) {
    const text = t('addresses.stay.between', { from: month(from), to: month(to) });
    return text.charAt(0).toLocaleUpperCase() + text.slice(1);
  }
  if (to) return t('addresses.stay.until', { date: month(to) });
  if (from) return t('addresses.stay.since', { date: month(from) });
  // «Home» is v1's default label: it says nothing on an address's own page
  return stay.label && stay.label !== 'Home' ? stay.label : '';
}

/** «7010 Trondheim · Norge»: the rest of the address, under the street. */
export function placeText(address: AddressDetail['address']): string {
  const town = [address.postal_code, address.city].filter(Boolean).join(' ');
  return [address.street2, town, address.country].filter(Boolean).join(' · ');
}

/** «2 bor her · 3 bodde her før» */
export function residentsText(detail: AddressDetail): string {
  const now = detail.currentResidents.length;
  const before = detail.previousResidents.length;
  return [
    now ? t('addresses.page.livesCount', { count: now }) : t('addresses.page.nobody'),
    before ? t('addresses.page.livedCount', { count: before }) : ''
  ]
    .filter(Boolean)
    .join(' · ');
}
