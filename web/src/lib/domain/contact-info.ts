// Contact info on a person page: what a pasted or typed text is (an e-mail address, a phone
// number, a Facebook or Instagram link …), and how it is stored, shown and opened.
import type { ContactField } from '#contracts';
import { safeHref } from '#lib/safe-href.ts';

/** Hosts of the networks v1 has field types for (contact_field_types, migrations 021 and 026). */
const NETWORKS: [type: string, hosts: string[]][] = [
  ['facebook', ['facebook.com', 'fb.com', 'fb.me', 'messenger.com']],
  ['instagram', ['instagram.com', 'instagr.am']],
  ['linkedin', ['linkedin.com', 'lnkd.in']],
  ['x', ['x.com', 'twitter.com']],
  ['snapchat', ['snapchat.com']],
  ['youtube', ['youtube.com', 'youtu.be']],
  ['tiktok', ['tiktok.com']]
];

const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;
const PHONE = /^\+?[\d\s().-]+$/;
const DOMAIN = /^[\p{L}\d-]+(\.[\p{L}\d-]+)+(:\d+)?([/?#]\S*)?$/u;

/** The host of a link without «www.» and «m.», or null when it is not a link. */
export function hostOf(text: string): string | null {
  const value = text.trim();
  if (!value || /\s/.test(value) || EMAIL.test(value)) return null;
  const withScheme = /^https?:\/\//i.test(value)
    ? value
    : DOMAIN.test(value)
      ? `https://${value}`
      : null;
  if (!withScheme) return null;
  try {
    return new URL(withScheme).hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  } catch {
    return null;
  }
}

/**
 * What a pasted or typed text is: a field type's name (email, phone, facebook … website), or
 * null when it can't be told (then the user picks).
 */
export function detectFieldType(text: string): string | null {
  const value = text.trim();
  if (!value) return null;
  if (/^mailto:/i.test(value) || EMAIL.test(value)) return 'email';
  if (/^tel:/i.test(value)) return 'phone';
  const host = hostOf(value);
  if (host) {
    const network = NETWORKS.find(([, hosts]) =>
      hosts.some((h) => host === h || host.endsWith(`.${h}`))
    );
    return network ? network[0] : 'website';
  }
  if (PHONE.test(value) && value.replace(/\D/g, '').length >= 5) return 'phone';
  return null;
}

/** The value to store: links get https://, mailto: and tel: are taken off. */
export function fieldValue(type: string, text: string): string {
  const value = text.trim();
  if (type === 'email') return value.replace(/^mailto:/i, '');
  if (type === 'phone') return value.replace(/^tel:/i, '');
  if (hostOf(value) && !/^https?:\/\//i.test(value)) return `https://${value}`;
  return value;
}

/** Where a field opens: tel:, mailto: or the link (v1: protocol + value unless it is a link). */
export function fieldHref(field: Pick<ContactField, 'type' | 'value' | 'protocol'>): string | null {
  const value = field.value.trim();
  if (field.type === 'phone') return `tel:${value.replace(/[^\d+]/g, '')}`;
  if (field.type === 'email') return safeHref(`mailto:${value}`, ['mailto']);
  if (/^https?:\/\//i.test(value)) return safeHref(value);
  if (!field.protocol) return null;
  // A field type's protocol is the household's own data: only web, mail and phone open.
  return safeHref(`${field.protocol}${value.replace(/^@/, '')}`, ['mailto', 'tel', 'sms']);
}

/** How a field reads: a link without https:// and www., anything else as it is. */
export function fieldText(field: Pick<ContactField, 'type' | 'value'>): string {
  const value = field.value.trim();
  if (field.type === 'phone' || field.type === 'email') return value;
  return value
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
}
