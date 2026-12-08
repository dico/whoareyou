// «Snart» items as Hjem's cards and the Kommer timeline show them: meta line, icon, link, key.
import { resolve } from '$app/paths';
import Flower2 from '@lucide/svelte/icons/flower-2';
import Gift from '@lucide/svelte/icons/gift';
import Heart from '@lucide/svelte/icons/heart';
import Snowflake from '@lucide/svelte/icons/snowflake';
import Star from '@lucide/svelte/icons/star';
import type { UpcomingItem } from '#contracts';
import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
import { clockText, whoseGroup } from './group-dates.ts';
import { groupIcon } from './groups.ts';
import { v2Path } from './nav.ts';
import { contextText } from './people.ts';
import { whenFrom } from './posts.ts';

/** The small line on a card: «Venn · om 3 dager», «Ellas klasse, 3B · kl. 17:00». */
export function soonMeta(item: UpcomingItem, now = new Date()): string {
  const when = whenFrom(item.date, now);
  if (item.kind === 'birthday')
    return [contextText(item.context), when].filter(Boolean).join(' · ');
  if (item.kind === 'anniversary') {
    const key = `home.soon.events.${item.event_type}`;
    return `${hasMessage(key) ? t(key) : t('home.soon.events.other')} · ${when}`;
  }
  // The day when there is no time
  if (item.kind === 'group_date') {
    const at = item.event.time ? clockText(item.event.time) : when;
    return `${whoseGroup(item.group, item.family)} · ${at}`;
  }
  const gifts = item.gifts.total
    ? t('home.soon.giftsReady', { ready: item.gifts.ready, total: item.gifts.total })
    : t('home.soon.giftsNone');
  return `${when} · ${gifts}`;
}

export const GIFT_STATUS = {
  bought: { tone: 'ok', key: 'home.soon.giftBought' },
  idea: { tone: 'idea', key: 'home.soon.giftIdea' },
  none: { tone: 'warn', key: 'home.soon.giftNone' }
} as const;

export function soonIcon(item: UpcomingItem) {
  if (item.kind === 'gift_event') return item.event.event_type === 'christmas' ? Snowflake : Gift;
  if (item.kind === 'group_date') return groupIcon(item.group.type);
  if (item.kind === 'anniversary') {
    if (item.event_type === 'passed_away') return Flower2;
    return item.event_type === 'married' || item.event_type === 'engaged' ? Heart : Star;
  }
  return Gift;
}

export function soonHref(item: UpcomingItem): string {
  if (item.kind === 'gift_event') return v2Path('/gifts');
  if (item.kind === 'group_date') return resolve('/groups/[uuid=uuid]', { uuid: item.group.uuid });
  return resolve('/contacts/[uuid=uuid]', { uuid: item.person.uuid });
}

export function soonKey(item: UpcomingItem): string {
  if (item.kind === 'gift_event') return `gift-${item.event.uuid}`;
  if (item.kind === 'group_date') return `group-${item.event.id}`;
  return `${item.kind}-${item.date}-${item.person.uuid}`;
}
