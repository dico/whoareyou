// Hurtigvisning of a product or a gift (ProductPeek, mounted once in the app layout), like
// peek() for a person: a product's name in the product list or «Forslag» opens the product in a
// panel, and a gift on the gift plan, in «Fått» or in a product's history opens the gift: its
// product and its own fields together, changed in place (the owner's notes, 9 and 12 Dec). The
// page stays where it is. `productPeekLink` and `giftPeekLink` make an ordinary link to the
// product's page open the panel instead, while ⌘/Ctrl-click, middle click and «open in new
// tab» still open the page.
import type { GiftCard } from '#contracts';
import { closePeek, plainClick } from './peek.svelte.ts';

/** A gift in the panel, and where it was opened from. */
export type GiftAt = {
  uuid: string;
  /** The gift as the page had it: shown until (and unless) a fresher copy is found. */
  seed: GiftCard;
  /** The plan it was opened on: its occasion, and the recipient's row (null: none yet). */
  plan: { event: string; row: string | null } | null;
  /** What «Vis» shows together with it (the plan row's key; else the gift's own uuid). */
  secret: string;
  /** Opened from this product's panel: the back arrow goes there. */
  from: string | null;
};

export const productPeekState = $state<{ uuid: string; gift: GiftAt | null }>({
  uuid: '',
  gift: null
});

/** Whether the panel is open (at a product or at a gift). */
export function productPeekOpen(): boolean {
  return productPeekState.uuid !== '' || productPeekState.gift !== null;
}

/** Opens the panel at this product (a person's panel, if open, gives way). */
export function peekProduct(uuid: string): void {
  closePeek();
  productPeekState.gift = null;
  productPeekState.uuid = uuid;
}

/** Opens the panel at this gift: its product on top, then the gift's own fields. */
export function peekGift(
  gift: GiftCard,
  opts: { plan?: GiftAt['plan']; secret?: string; from?: string | null } = {}
): void {
  closePeek();
  productPeekState.uuid = '';
  productPeekState.gift = {
    uuid: gift.uuid,
    seed: gift,
    plan: opts.plan ?? null,
    secret: opts.secret ?? gift.uuid,
    from: opts.from ?? null
  };
}

/**
 * The open gift changed where the panel cannot see it yet (another product, another occasion):
 * what it shows until a fresher copy is found.
 */
export function updatePeekedGift(patch: Partial<GiftCard>, plan?: GiftAt['plan']): void {
  const at = productPeekState.gift;
  if (!at) return;
  productPeekState.gift = {
    ...at,
    seed: { ...at.seed, ...patch },
    plan: plan === undefined ? at.plan : plan
  };
}

export function closeProductPeek(): void {
  productPeekState.uuid = '';
  productPeekState.gift = null;
}

/** For an onclick on a link to the product's page: a plain click opens the panel instead. */
export function productPeekLink(uuid: string) {
  return (event: MouseEvent) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    peekProduct(uuid);
  };
}

/** The same for a gift whose name links to its product's page: a plain click opens the gift. */
export function giftPeekLink(gift: GiftCard, opts: Parameters<typeof peekGift>[1] = {}) {
  return (event: MouseEvent) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    peekGift(gift, opts);
  };
}
