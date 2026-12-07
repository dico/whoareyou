// Labels («Merkelapper»): the colours to pick from and the words for a label. The colours are
// v1's (#007AFF was its default), so labels made in v1 match one of them.
import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';

export const LABEL_COLOURS = [
  { value: '#007AFF', name: 'labels.colors.blue' },
  { value: '#34C759', name: 'labels.colors.green' },
  { value: '#FF9500', name: 'labels.colors.orange' },
  { value: '#FF3B30', name: 'labels.colors.red' },
  { value: '#AF52DE', name: 'labels.colors.purple' },
  { value: '#FF2D55', name: 'labels.colors.pink' },
  { value: '#5AC8FA', name: 'labels.colors.teal' },
  { value: '#8E8E93', name: 'labels.colors.grey' }
] as const satisfies readonly { value: string; name: MessageKey }[];

export const DEFAULT_LABEL_COLOUR = LABEL_COLOURS[0].value;

/** The colours to offer: v1's, and the label's own when it has another one. */
export function colourChoices(current: string | null): { value: string; name: string }[] {
  const choices: { value: string; name: string }[] = LABEL_COLOURS.map((c) => ({
    value: c.value,
    name: t(c.name)
  }));
  const own = current?.toUpperCase();
  if (own && !choices.some((c) => c.value === own)) {
    choices.push({ value: own, name: t('labels.colors.other') });
  }
  return choices;
}

/** «1 person», «12 personer». */
export function peopleCount(count: number): string {
  return count === 1 ? t('labels.peopleOne') : t('labels.people', { count });
}
