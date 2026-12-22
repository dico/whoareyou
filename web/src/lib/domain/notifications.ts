// Notifications in words: the sentence, icon, picture and where it leads, from the
// format each type stores (shared/contracts/src/notifications.ts). The bell and the list use
// this, so a notification says the same everywhere.
import type { Component } from 'svelte';
import Bell from '@lucide/svelte/icons/bell';
import Cake from '@lucide/svelte/icons/cake';
import CalendarHeart from '@lucide/svelte/icons/calendar-heart';
import Flower2 from '@lucide/svelte/icons/flower-2';
import History from '@lucide/svelte/icons/history';
import MessageCircle from '@lucide/svelte/icons/message-circle';
import MessageSquareText from '@lucide/svelte/icons/message-square-text';
import ShieldAlert from '@lucide/svelte/icons/shield-alert';
import type { NotificationItem, NotificationOverride } from '#contracts';
import { hasMessage, intlLocale, locale, t } from '#lib/i18n/i18n.svelte.ts';
import { daysBetween } from '#lib/ui/format.ts';
import { countryName } from './system.ts';

export type Described = {
  text: string;
  icon: Component;
  /** A picture from the post or memory (a path under /uploads), shown instead of the icon. */
  thumb: string | null;
};

const ICONS: Record<string, Component> = {
  birthday: Cake,
  anniversary: CalendarHeart,
  reminder: Bell,
  memory: History,
  family_post: MessageSquareText,
  family_comment: MessageCircle,
  security: ShieldAlert
};

/** The types, in the order the settings show them (backend domain/notifications/rules.ts). */
export const NOTIFICATION_TYPES = [
  'birthday',
  'anniversary',
  'reminder',
  'memory',
  'family_post',
  'family_comment'
] as const;

export function notificationIcon(type: string): Component {
  return ICONS[type] ?? Bell;
}

const camel = (type: string) => type.replace(/_(.)/g, (_, c: string) => c.toUpperCase());

/** «Bursdag», «Nytt innlegg» … (v1's words). */
export function typeLabel(type: string): string {
  const key = `notifications.types.${camel(type)}`;
  return hasMessage(key) ? t(key) : type;
}

/** «Når en kontakt har bursdag i dag» … */
export function typeDescription(type: string): string {
  const key = `notifications.descriptions.${camel(type)}`;
  return hasMessage(key) ? t(key) : '';
}

/** A scope in words; «favorites» is shown as «Nære – familie og de du følger». */
export function scopeLabel(scope: string): string {
  const key = `notifications.scope.${scope}`;
  return hasMessage(key) ? t(key) : scope;
}

/** A scope in a word or two, after «Som vanlig:»: «Nære», «alle», «av». */
export function scopeShort(scope: string): string {
  const key = `notifications.scopeShort.${scope}`;
  return hasMessage(key) ? t(key) : scope;
}

const parts = (body: string | null) => (body ?? '').split('|');

const ORDINAL_SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ordinalRules = new Intl.PluralRules('en', { type: 'ordinal' });
/** 35 → «35th», 21 → «21st». */
export function englishOrdinal(n: number): string {
  return `${n}${ORDINAL_SUFFIX[ordinalRules.select(n)] ?? 'th'}`;
}
/** The age as the birthday text has it: «35» (35-årsdagen), in English «35th». */
const ageWord = (n: number) => (locale() === 'en' ? englishOrdinal(n) : String(n));

/** «Gratulér Ola med dagen!», «Kari: Første snøen i dag» … */
export function describeNotification(
  n: Pick<NotificationItem, 'type' | 'title' | 'body'>
): Described {
  const icon = ICONS[n.type] ?? Bell;
  switch (n.type) {
    case 'birthday': {
      // "uuid|age" when the birth year is known: «Gratulér Veronica med 35-årsdagen!»
      const age = Number.parseInt(parts(n.body)[1] ?? '', 10);
      const text =
        age > 0
          ? t('notifications.birthdayAge', { name: n.title, age: ageWord(age) })
          : t('notifications.birthday', { name: n.title });
      return { text, icon, thumb: null };
    }
    case 'anniversary': {
      const [, eventType = '', years = ''] = parts(n.body);
      const params = {
        name: n.title,
        years: t(years === '1' ? 'notifications.yearOne' : 'notifications.yearMany', { years })
      };
      const typed = `notifications.anniversaryByType.${eventType}`;
      const label = `lifeEvents.types.${eventType}`;
      const text = hasMessage(typed)
        ? t(typed, params)
        : t('notifications.anniversary', {
            ...params,
            event: hasMessage(label) ? t(label) : eventType
          });
      return { text, icon: eventType === 'passed_away' ? Flower2 : icon, thumb: null };
    }
    case 'memory': {
      const [count = '1', thumb = ''] = parts(n.body);
      return {
        text: t('notifications.memory', {
          n: Number.parseInt(count, 10) || 1,
          years: Number.parseInt(n.title, 10) || 1
        }),
        icon,
        thumb: thumb || null
      };
    }
    case 'family_post': {
      const [, thumb = '', preview = ''] = parts(n.body);
      return {
        text: preview
          ? t('notifications.familyPostWithPreview', { name: n.title, preview })
          : t('notifications.familyPost', { name: n.title }),
        icon,
        thumb: thumb || null
      };
    }
    case 'family_comment': {
      const [, preview = ''] = parts(n.body);
      return {
        text: t('notifications.familyComment', { name: n.title, preview }),
        icon,
        thumb: null
      };
    }
    case 'security':
      return { text: securityText(n.title, n.body), icon, thumb: null };
    default:
      return { text: n.title, icon, thumb: null };
  }
}

/**
 * A security alert (backend domain/notifications/security-alerts.ts): the title is its kind,
 * the body its words as JSON. A country code is shown by name. An unknown kind shows a
 * general sentence.
 */
function securityText(kind: string, body: string | null): string {
  let params: Record<string, string | number> = {};
  try {
    const parsed: unknown = JSON.parse(body ?? '{}');
    if (parsed && typeof parsed === 'object') params = parsed as Record<string, string | number>;
  } catch {
    // An old or broken body: the general sentence below
  }
  if (typeof params.country === 'string')
    params = { ...params, country: countryName(params.country, intlLocale()) };
  const key = `notifications.security.${camel(kind)}`;
  if (kind === 'large_export' && params.full)
    return t('notifications.security.largeExportFull', params);
  // many_reads: an account or a portal guest; an AI key (or no `by`) uses the plain key
  if (kind === 'many_reads' && params.by === 'account')
    return t('notifications.security.manyReadsAccount', params);
  if (kind === 'many_reads' && params.by === 'guest')
    return t('notifications.security.manyReadsGuest', params);
  return hasMessage(key) ? t(key, params) : t('notifications.security.other');
}

/**
 * Where a notification leads, as a path inside the app plus its query (v1's paths, which v2
 * keeps). Only paths in the app: anything else leads nowhere.
 */
export function notificationTarget(link: string | null): { path: string; search: string } | null {
  if (!link || !link.startsWith('/') || link.startsWith('//')) return null;
  const url = new URL(link, 'http://app.invalid');
  return { path: url.pathname, search: url.search };
}

export type DayGroup = 'today' | 'yesterday' | 'earlier';

/** Newest first, in I dag / I går / Tidligere. Empty groups are left out. */
export function groupByDay<T extends { created_at: string }>(
  items: readonly T[],
  now = new Date()
): { day: DayGroup; items: T[] }[] {
  const groups: Record<DayGroup, T[]> = { today: [], yesterday: [], earlier: [] };
  for (const item of items) {
    const days = daysBetween(new Date(item.created_at), now);
    groups[days <= 0 ? 'today' : days === 1 ? 'yesterday' : 'earlier'].push(item);
  }
  return (['today', 'yesterday', 'earlier'] as const)
    .map((day) => ({ day, items: groups[day] }))
    .filter((g) => g.items.length > 0);
}

export type PersonOverrides = {
  uuid: string;
  name: string;
  avatar: string | null;
  list: NotificationOverride[];
};

/** The overrides as one entry per person, by name. */
export function overridesByPerson(overrides: readonly NotificationOverride[]): PersonOverrides[] {
  const byPerson = new Map<string, PersonOverrides>();
  for (const o of overrides) {
    const entry = byPerson.get(o.contact_uuid) ?? {
      uuid: o.contact_uuid,
      name: o.last_name ? `${o.first_name} ${o.last_name}` : o.first_name,
      avatar: o.avatar,
      list: []
    };
    entry.list.push(o);
    byPerson.set(o.contact_uuid, entry);
  }
  return [...byPerson.values()].sort((a, b) => a.name.localeCompare(b.name));
}
