// The wish's panel (WishPeek, mounted once in the app layout), like the product's: a press on
// a wish on «Ønskelister», or on «Ønsket av» in a product's panel, opens it at the right
// (a sheet from the bottom on a phone). Only one panel holds the right side at a time.
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { QueryClient } from '@tanstack/svelte-query';
import { wishlistQuery } from '#lib/api/queries/gifts.ts';
import type { WishAt } from './gifts.ts';
import { closePeek } from './peek.svelte.ts';
import { closeProductPeek } from './product-peek.svelte.ts';

export const wishPeekState = $state<{ at: WishAt | null }>({ at: null });

/** Opens the panel at this wish (a person's or a product's panel gives way). */
export function peekWish(at: WishAt): void {
  closePeek();
  closeProductPeek();
  wishPeekState.at = at;
}

export function closeWishPeek(): void {
  wishPeekState.at = null;
}

/** A wish as a product's detail lists it («Ønsket av»). */
type WishedBy = { id: number; wishlist_uuid: string; contact_uuid: string; first_name: string };

/**
 * Opens a wish from a product's «Ønsket av»: its list is read (or taken from the cache) for
 * the wish as the list has it. If that fails, «Ønskelister» opens instead.
 */
export async function peekWishedBy(client: QueryClient, w: WishedBy): Promise<void> {
  const wish = await client
    .fetchQuery(wishlistQuery(w.wishlist_uuid))
    .then((data) => data.items.find((i) => i.id === w.id))
    .catch(() => undefined);
  if (wish) {
    peekWish({
      list: w.wishlist_uuid,
      bought: false,
      person: { uuid: w.contact_uuid, first_name: w.first_name },
      wish
    });
  } else await goto(resolve('/gifts/wishlists'));
}
