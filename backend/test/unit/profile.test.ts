import { describe, expect, it } from 'vitest';
import { sectionsFor } from '../../src/domain/contacts/profile.ts';

const none = {
  family: false,
  isSelf: false,
  hasHowWeMet: false,
  groups: 0,
  fields: 0,
  familyRelations: 0,
  posts: 0,
  hasNotes: false,
  givesGifts: false,
  occasionDays: null,
  hasGifts: false,
  hasWishes: false
};

describe('person page sections', () => {
  it('shows nothing that would be empty', () => {
    expect(sectionsFor(none)).toEqual({
      how_we_know: false,
      contact: false,
      family: false,
      timeline: false,
      notes: false,
      gifts: false
    });
  });

  it('explains how you know someone outside the family', () => {
    expect(sectionsFor({ ...none, hasHowWeMet: true }).how_we_know).toBe(true);
    expect(sectionsFor({ ...none, groups: 1 }).how_we_know).toBe(true);
    // Family and yourself need no explaining.
    expect(sectionsFor({ ...none, family: true, groups: 1 }).how_we_know).toBe(false);
    expect(sectionsFor({ ...none, isSelf: true, hasHowWeMet: true }).how_we_know).toBe(false);
  });

  it('shows contact, family, timeline and notes when there is something in them', () => {
    expect(sectionsFor({ ...none, fields: 2, familyRelations: 1, posts: 4, hasNotes: true })).toEqual({
      how_we_know: false,
      contact: true,
      family: true,
      timeline: true,
      notes: true,
      gifts: false
    });
  });

  it('shows the gift card whenever they have gifts or wishes', () => {
    expect(sectionsFor({ ...none, hasGifts: true }).gifts).toBe(true);
    expect(sectionsFor({ ...none, hasWishes: true }).gifts).toBe(true);
  });

  it('without gifts or wishes, shows the gift card for people the family gives to near an occasion', () => {
    expect(sectionsFor({ ...none, givesGifts: true, occasionDays: 21 }).gifts).toBe(true);
    expect(sectionsFor({ ...none, givesGifts: true, occasionDays: 41 }).gifts).toBe(true);
    expect(sectionsFor({ ...none, givesGifts: true, occasionDays: 42 }).gifts).toBe(false);
    expect(sectionsFor({ ...none, givesGifts: true, occasionDays: null }).gifts).toBe(false);
    // An acquaintance with a birthday next week gets no gift card.
    expect(sectionsFor({ ...none, givesGifts: false, occasionDays: 5 }).gifts).toBe(false);
  });
});
