// The shopping list (/gifts/shopping): the gifts at «Skal kjøpes», under the shop each is
// bought at. A product's shop is its own link, the top one in «Butikklenker» (dragged there).
// The same product for several people is one line, «2× Lego»; one for someone in the
// household stays a line of its own, so «Vis» shows only what is theirs.
import type { ShoppingGift } from '#contracts';

export type ShoppingLine = {
  key: string;
  shop: string | null;
  title: string;
  /** One gift's price (the gift's own, else the product's). */
  price: string | null;
  hiddenFrom: string | null;
  gifts: ShoppingGift[];
};

export type ShopGroup = { shop: string | null; lines: ShoppingLine[]; total: number };

/** The lines, one per product (and household member), in the order the gifts came. */
export function shoppingLines(gifts: readonly ShoppingGift[]): ShoppingLine[] {
  const lines = new Map<string, ShoppingLine>();
  for (const g of gifts) {
    const key = `${g.product_uuid ?? g.uuid}|${g.hidden_from ?? ''}`;
    const line = lines.get(key);
    if (line) line.gifts.push(g);
    else
      lines.set(key, {
        key,
        shop: g.shop,
        title: g.title,
        price: g.price,
        hiddenFrom: g.hidden_from,
        gifts: [g]
      });
  }
  return [...lines.values()];
}

/** The lines by shop, A–Z, and the ones with no shop last. */
export function shopGroups(lines: readonly ShoppingLine[]): ShopGroup[] {
  const groups = new Map<string | null, ShopGroup>();
  for (const line of lines) {
    let group = groups.get(line.shop);
    if (!group) {
      group = { shop: line.shop, lines: [], total: 0 };
      groups.set(line.shop, group);
    }
    group.lines.push(line);
    group.total += line.gifts.reduce((sum, g) => sum + (Number(g.price) || 0), 0);
  }
  return [...groups.values()].sort((a, b) =>
    a.shop === null ? 1 : b.shop === null ? -1 : a.shop.localeCompare(b.shop, 'nb')
  );
}
