import { describe, expect, it } from 'vitest';
import type { ShoppingGift } from '#contracts';
import { shopGroups, shoppingLines } from './shopping.ts';

const gift = (over: Partial<ShoppingGift>): ShoppingGift => ({
  uuid: 'g',
  title: 'Lego',
  status: 'planned',
  order_type: 'outgoing',
  price: '499.00',
  image: null,
  product_uuid: 'p1',
  amount: false,
  event_uuid: null,
  from_wishlist: false,
  ours: true,
  notes: null,
  visibility: 'shared',
  giver_name: null,
  shop: 'xxl.no',
  givers: [],
  recipients: [],
  event_name: null,
  hidden_from: null,
  ...over
});

describe('shoppingLines', () => {
  it('makes one line of the same product for several people', () => {
    const lines = shoppingLines([gift({ uuid: 'a' }), gift({ uuid: 'b' })]);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.gifts.map((g) => g.uuid)).toEqual(['a', 'b']);
  });

  it('keeps a gift for someone in the household on a line of its own', () => {
    const lines = shoppingLines([gift({ uuid: 'a' }), gift({ uuid: 'b', hidden_from: 'Ailo' })]);
    expect(lines.map((l) => l.hiddenFrom)).toEqual([null, 'Ailo']);
  });

  it('gives each gift without a product its own line', () => {
    const lines = shoppingLines([
      gift({ uuid: 'a', product_uuid: null }),
      gift({ uuid: 'b', product_uuid: null })
    ]);
    expect(lines).toHaveLength(2);
  });
});

describe('shopGroups', () => {
  it('sorts the shops A–Z with no shop last, and adds up each one', () => {
    const groups = shopGroups(
      shoppingLines([
        gift({ uuid: 'a', product_uuid: 'p1', shop: null }),
        gift({ uuid: 'b', product_uuid: 'p2', shop: 'xxl.no', price: '100.00' }),
        gift({ uuid: 'c', product_uuid: 'p2', shop: 'xxl.no', price: '100.00' }),
        gift({ uuid: 'd', product_uuid: 'p3', shop: 'elkjop.no' })
      ])
    );
    expect(groups.map((g) => g.shop)).toEqual(['elkjop.no', 'xxl.no', null]);
    expect(groups[1]?.total).toBe(200);
  });
});
