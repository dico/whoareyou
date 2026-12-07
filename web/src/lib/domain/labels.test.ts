import { describe, expect, it } from 'vitest';
import { colourChoices, LABEL_COLOURS, peopleCount } from './labels.ts';

describe('labels', () => {
  it('offers v1’s colours, and keeps a label’s own colour as one more', () => {
    expect(colourChoices(null)).toHaveLength(LABEL_COLOURS.length);
    expect(colourChoices('#34c759')).toHaveLength(LABEL_COLOURS.length);
    expect(colourChoices('#123456').at(-1)).toEqual({ value: '#123456', name: 'Egen farge' });
  });

  it('counts people in words', () => {
    expect(peopleCount(1)).toBe('1 person');
    expect(peopleCount(0)).toBe('0 personer');
    expect(peopleCount(12)).toBe('12 personer');
  });
});
