// Hurtigvisning of a product (ProductPeek, mounted once in the app layout), like peek() for a
// person: a product's name in the gift plan, «Fått», «Tidligere år» or the product list opens
// it in a panel, so the page stays where it is (the owner's note, 9 Dec). `productPeekLink`
// makes an ordinary link to the product's page open the panel instead, while ⌘/Ctrl-click,
// middle click and «open in new tab» still open the page.
import { closePeek, plainClick } from './peek.svelte.ts';

export const productPeekState = $state<{ uuid: string }>({ uuid: '' });

/** Opens the panel at this product (a person's panel, if open, gives way). */
export function peekProduct(uuid: string): void {
  closePeek();
  productPeekState.uuid = uuid;
}

export function closeProductPeek(): void {
  productPeekState.uuid = '';
}

/** For an onclick on a link to the product's page: a plain click opens the panel instead. */
export function productPeekLink(uuid: string) {
  return (event: MouseEvent) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    peekProduct(uuid);
  };
}
