import { describe, expect, it } from 'vitest';
import type { GiftCard, GiftOccasion, PlanPerson } from '#contracts';
import {
  byState,
  fromText,
  giftHint,
  insightHtml,
  isSuggestion,
  isUrl,
  lastHint,
  nameFromUrl,
  nearText,
  nextChristmas,
  occasionLine,
  priceOf,
  shareFor,
  shareTitle,
  shareUrl,
  statusTone,
  surpriseFor,
  thingTitle,
  whenText,
  wishCount
} from './gifts.ts';

function gift(extra: Partial<GiftCard> = {}): GiftCard {
  return {
    uuid: 'g1',
    title: 'Lego Minecraft Grotten',
    status: 'idea',
    order_type: 'outgoing',
    price: null,
    image: null,
    product_uuid: null,
    amount: false,
    event_uuid: null,
    from_wishlist: false,
    ours: false,
    notes: null,
    visibility: 'shared',
    giver_name: null,
    shop: null,
    givers: [],
    recipients: [],
    ...extra
  };
}

const christmas: GiftOccasion = {
  uuid: 'e1',
  name: 'Jul 2026',
  event_type: 'christmas',
  date: '2026-12-24',
  directions: 'both',
  honorees: [],
  budget: null
};

const now = new Date(2026, 11, 3, 15, 0);

describe('gifts in words', () => {
  it('says when an occasion is', () => {
    expect(whenText('2026-12-24', now)).toBe('om 21 dager');
    expect(whenText('2026-12-04', now)).toBe('i morgen');
    expect(whenText('2026-12-03', now)).toBe('i dag');
    expect(occasionLine(christmas, now)).toBe('24. desember · om 21 dager');
    expect(nearText({ kind: 'christmas', name: null, date: '2026-12-24', days: 21 })).toBe(
      'Jul om 21 dager'
    );
  });

  it('calls the family «dere» and names other givers', () => {
    expect(fromText(gift({ ours: true }))).toBe('dere');
    expect(
      fromText(
        gift({
          givers: [
            { type: 'contact', uuid: 'a', first_name: 'Aud', last_name: null, avatar: null },
            { type: 'contact', uuid: 'b', first_name: 'Leif', last_name: null, avatar: null }
          ]
        })
      )
    ).toBe('Aud og Leif');
  });

  it('hints at last year, the idea and the wishes', () => {
    expect(lastHint({ title: 'Kaffekvern', date: '2025-12-24' }, christmas)).toBe(
      'I fjor: Kaffekvern fra dere'
    );
    expect(lastHint({ title: 'Hodelykt', date: '2023-12-24' }, christmas)).toBe(
      '2023: Hodelykt fra dere'
    );
    expect(giftHint([gift({ from_wishlist: true })])).toBe(
      'Lego Minecraft Grotten · fra ønskelisten'
    );
    expect(giftHint([gift(), gift({ uuid: 'g2' })])).toBe('Lego Minecraft Grotten +1');
    expect(wishCount(1)).toBe('1 ønske');
    expect(wishCount(3)).toBe('3 ønsker');
  });

  it('puts the repeated word in bold, escaped', () => {
    expect(
      insightHtml({ repeated: { word: 'Lego', times: 3, event_type: 'christmas' }, open_wishes: 2 })
    ).toBe('Dere har gitt <b>Lego</b> de 3 siste julene. Ønskelisten har 2 ønsker.');
    expect(
      insightHtml({ repeated: { word: '<i>', times: 2, event_type: 'birthday' }, open_wishes: 0 })
    ).toContain('<b>&lt;i&gt;</b>');
    expect(insightHtml({ repeated: null, open_wishes: 0 })).toBeNull();
  });
});

describe('gift rules on the page', () => {
  it('shows ideas as ideas and anything bought as done', () => {
    expect(statusTone('idea')).toBe('idea');
    expect(statusTone('reserved')).toBe('idea');
    expect(statusTone('wrapped')).toBe('ok');
    expect(statusTone('cancelled')).toBe('none');
  });

  it('groups the plan by state', () => {
    const entry = (uuid: string, state: PlanPerson['state']): PlanPerson => ({
      person: { uuid, first_name: uuid, last_name: null, avatar: null },
      state,
      gifts: [],
      last: null,
      wishes: 0
    });
    const groups = byState([entry('a', 'ready'), entry('b', 'missing'), entry('c', 'missing')]);
    expect(groups.missing.map((p) => p.person.uuid)).toEqual(['b', 'c']);
    expect(groups.idea).toEqual([]);
    expect(groups.ready).toHaveLength(1);
  });

  it('plans this Christmas until Christmas Eve, then the next', () => {
    expect(nextChristmas(now)).toEqual({ name: 'Jul 2026', date: '2026-12-24' });
    expect(nextChristmas(new Date(2026, 11, 26))).toEqual({ name: 'Jul 2027', date: '2027-12-24' });
  });

  it('keeps a gift for someone in the household a surprise until it is given', () => {
    const ailo = {
      type: 'contact' as const,
      uuid: 'p-ailo',
      first_name: 'Ailo',
      last_name: null,
      avatar: null
    };
    const home = new Set(['p-ailo']);
    expect(surpriseFor(gift({ recipients: [ailo] }), home)).toBe('Ailo');
    expect(surpriseFor(gift({ recipients: [ailo], status: 'given' }), home)).toBeNull();
    expect(surpriseFor(gift({ recipients: [ailo], order_type: 'incoming' }), home)).toBeNull();
    expect(surpriseFor(gift({ recipients: [ailo] }), new Set())).toBeNull();
  });

  it('does not count a suggestion (no recipient yet) as a gift', () => {
    expect(isSuggestion(gift())).toBe(true);
    expect(isSuggestion(gift({ order_type: 'incoming' }))).toBe(false);
    expect(
      isSuggestion(
        gift({ recipients: [{ type: 'company', uuid: 'c1', name: '3B', avatar: null }] })
      )
    ).toBe(false);
  });

  it('reads prices and links as people type them', () => {
    expect(priceOf('449')).toBe(449);
    expect(priceOf('1 299,50')).toBe(1299.5);
    expect(priceOf('')).toBeNull();
    expect(priceOf('gratis')).toBeNull();
    expect(isUrl('https://www.ark.no/produkt/123')).toBe(true);
    expect(isUrl('Lego')).toBe(false);
    expect(thingTitle({ title: 'Ullsokker' })).toBe('Ullsokker');
    expect(
      thingTitle({ product: { uuid: 'p', name: 'Kokebok', image_url: null, default_price: null } })
    ).toBe('Kokebok');
  });
});

describe('share links', () => {
  it('are /w/<token> at the root, like v1’s, so old links still work', () => {
    expect(shareUrl('ab12', 'https://whoareyou.example')).toBe('https://whoareyou.example/w/ab12');
  });

  it('are titled by whose lists they show', () => {
    expect(shareTitle(['Ola', 'Kari'])).toBe('Ønskelisten til Ola og Kari');
    expect(shareTitle([])).toBe('Ønskelister');
  });

  it('a person’s link is the one just for them, or else one they are on', () => {
    const both = { uuid: 's1', contacts: [{ uuid: 'ola' }, { uuid: 'kari' }] };
    const ola = { uuid: 's2', contacts: [{ uuid: 'ola' }] };
    expect(shareFor('ola', [both, ola])).toBe(ola);
    expect(shareFor('kari', [both, ola])).toBe(both);
    expect(shareFor('jonas', [both, ola])).toBeUndefined();
  });
});

describe('nameFromUrl', () => {
  it('guesses a name from the last part of a shop address with words in it', () => {
    expect(
      nameFromUrl(
        'https://www.elkjop.no/product/pc-datautstyr-og-kontor/pc-tilbehor/mus-tastatur/tastatur/logitech-g-g316-x-98-gamingtastatur-hvit/1109235?qid=abc'
      )
    ).toBe('Logitech G G316 X 98 gamingtastatur hvit');
    expect(nameFromUrl('https://www.amazon.de/Logitech-G316-Keyboard/dp/B0CX12ABCD/')).toBe(
      'Logitech G316 Keyboard'
    );
    expect(nameFromUrl('https://shop.no/ullgenser-til-barn-p1109235.html')).toBe(
      'Ullgenser til barn'
    );
    expect(nameFromUrl('https://www.xxl.no/sony-playstation-5/p/1234567_1_style')).toBe(
      'Sony playstation 5'
    );
    expect(nameFromUrl('https://www.power.no/tv/samsung-55-4k-qled-tv/p-3200001/')).toBe(
      'Samsung 55 4K qled tv'
    );
    expect(nameFromUrl('https://shop.no/gave-i-3-farger')).toBe('Gave i 3 farger');
  });

  it('falls back to the shop when the path has no name', () => {
    expect(nameFromUrl('https://www.komplett.no/product/1109235')).toBe('komplett.no');
    expect(nameFromUrl('https://www.komplett.no/')).toBe('komplett.no');
  });
});
