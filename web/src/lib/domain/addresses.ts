// Words on the address page (/addresses/<id>) and in a person's address sheet: when someone
// lived there, the line under the street, and the kind of address. Pure, so it can be tested
// without the page.
import type { AddressDetail, AddressStay, ContactAddress } from '#contracts';
import { t } from '#lib/i18n/i18n.svelte.ts';
import { formatMonthYear, parseDay } from '#lib/ui/format.ts';

const month = (day: string) => formatMonthYear(parseDay(day));

/** An address on its own, to change for everyone who lives there (the address page). */
export type EditAddress = Pick<
  ContactAddress,
  'address_id' | 'street' | 'postal_code' | 'city' | 'country'
>;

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
  return kindOf(stay.label);
}

/**
 * The kind of a person's address («Hytte», «Pendlerbolig»), from their stay's label. v1's
 * default «Home» and a plain «Hjem» say nothing: that is just where they live.
 */
export function kindOf(label: string | null | undefined): string {
  const text = label?.trim() ?? '';
  return /^(home|hjem)$/i.test(text) ? '' : text;
}

/** The kinds offered with one click in the address sheet. */
export const addressKinds = () => [
  t('addresses.sheet.kindCabin'),
  t('addresses.sheet.kindCommuter'),
  t('addresses.sheet.kindSecond')
];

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
