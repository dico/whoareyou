// Gifts: the plan, a person's history, occasions, wishlists and products.
// Everything lives under ['gifts'], so realtime (gift.* events) refreshes it all.
import { queryOptions, type QueryKey } from '@tanstack/svelte-query';
import {
  FamilyMembers,
  GiftCreated,
  GiftEventList,
  GiftHistory,
  GiftIdCreated,
  GiftImageSaved,
  GiftPlanning,
  GiftProductCreated,
  GiftProductDetail,
  GiftProductList,
  ProductScrape,
  PublicWishlist,
  WishlistDetail,
  WishlistList,
  WishlistShareCreated,
  WishlistShareList,
  type GiftEventDirections,
  type GiftEventType,
  type GiftStatus
} from '#contracts';
import { apiGet, apiSend, publicGet } from '../client.ts';
import { mutation } from '../mutations.ts';

const ALL: QueryKey = ['gifts'];

/** The plan for an occasion; the next one when `event` is null. */
export const planningQuery = (event: string | null) =>
  queryOptions({
    queryKey: ['gifts', 'planning', event ?? ''] as const,
    queryFn: ({ signal }) =>
      apiGet(`/gifts/planning${event ? `?event=${encodeURIComponent(event)}` : ''}`, GiftPlanning, {
        signal
      }),
    staleTime: 30_000
  });

/** What someone got and gave, their wishes and the next occasion. */
export const historyQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['gifts', 'history', uuid] as const,
    queryFn: ({ signal }) => apiGet(`/gifts/history/${uuid}`, GiftHistory, { signal }),
    staleTime: 30_000
  });

export const eventsQuery = () =>
  queryOptions({
    queryKey: ['gifts', 'events'] as const,
    queryFn: ({ signal }) => apiGet('/gifts/events', GiftEventList, { signal }),
    staleTime: 60_000
  });

export const wishlistsQuery = () =>
  queryOptions({
    queryKey: ['gifts', 'wishlists'] as const,
    queryFn: ({ signal }) => apiGet('/gifts/wishlists', WishlistList, { signal }),
    staleTime: 60_000
  });

export const wishlistQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['gifts', 'wishlist', uuid] as const,
    queryFn: ({ signal }) => apiGet(`/gifts/wishlists/${uuid}`, WishlistDetail, { signal }),
    staleTime: 30_000
  });

/** Products by name; the search runs on the server. */
export const productsQuery = (search = '') =>
  queryOptions({
    queryKey: ['gifts', 'products', search] as const,
    queryFn: ({ signal }) =>
      apiGet(
        `/gifts/products?limit=200${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        GiftProductList,
        { signal }
      ),
    staleTime: 60_000
  });

/** A product with its shop links, who got it and who wishes for it. */
export const productQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['gifts', 'product', uuid] as const,
    queryFn: ({ signal }) => apiGet(`/gifts/products/${uuid}`, GiftProductDetail, { signal }),
    staleTime: 30_000
  });

/** The family (household members), for «fra dere». */
export const familyQuery = () =>
  queryOptions({
    queryKey: ['gifts', 'family'] as const,
    queryFn: ({ signal }) => apiGet('/auth/household', FamilyMembers, { signal }),
    staleTime: 10 * 60_000
  });

/** The links that show wishlists without a login, with whose lists each one covers. */
export const sharesQuery = () =>
  queryOptions({
    queryKey: ['gifts', 'shares'] as const,
    queryFn: ({ signal }) => apiGet('/gifts/wishlist-shares', WishlistShareList, { signal }),
    staleTime: 60_000
  });

/**
 * A shared link's page, read without the login (routes/(public)/w). Not under ['gifts']:
 * whoever has the link is not signed in, and realtime does not run there.
 */
export const publicWishlistQuery = (token: string) =>
  queryOptions({
    queryKey: ['public-wishlist', token] as const,
    queryFn: ({ signal }) =>
      publicGet(`/public/wishlists/${encodeURIComponent(token)}`, PublicWishlist, { signal }),
    staleTime: 60_000
  });

/** What a shop's page says about a product (name, picture, price). */
export function scrapeProduct(url: string) {
  return apiGet(`/gifts/products/scrape?url=${encodeURIComponent(url)}`, ProductScrape);
}

// ── Gifts ───────────────────────────────────────────────────────────────────

export type GiftValues = {
  title?: string | null;
  product_uuid?: string | null;
  event_uuid?: string | null;
  status?: GiftStatus;
  order_type?: 'outgoing' | 'incoming';
  price?: number | null;
  notes?: string | null;
  visibility?: 'shared' | 'private';
  giver_uuids?: string[];
  recipient_uuids?: string[];
  giver_company_uuids?: string[];
  recipient_company_uuids?: string[];
  wishlist_item_id?: number;
};

/** The person pages the gift card may change on. */
const pagesOf = (uuids: readonly string[] = []): QueryKey[] =>
  uuids.map((uuid) => ['contacts', uuid, 'profile']);

/** A new gift (no uuid) or a change to one. Answers with the uuid. */
export const saveGift = mutation({
  fn: async (v: { uuid?: string; values: GiftValues }): Promise<string> => {
    if (!v.uuid) return (await apiSend('POST', '/gifts/orders', v.values, GiftCreated)).uuid;
    await apiSend('PUT', `/gifts/orders/${v.uuid}`, v.values);
    return v.uuid;
  },
  invalidates: (v) => [ALL, ...pagesOf(v.values.recipient_uuids)],
  silent: true
});

export const setGiftStatus = mutation({
  fn: (v: { uuid: string; status: GiftStatus }) =>
    apiSend('PATCH', `/gifts/orders/${v.uuid}/status`, { status: v.status }),
  invalidates: () => [ALL]
});

export const deleteGift = mutation({
  fn: (v: { uuid: string; recipients?: string[] }) => apiSend('DELETE', `/gifts/orders/${v.uuid}`),
  invalidates: (v) => [ALL, ...pagesOf(v.recipients)]
});

// ── Occasions ───────────────────────────────────────────────────────────────

export type EventValues = {
  name: string;
  event_type: GiftEventType;
  event_date: string | null;
  directions?: GiftEventDirections;
  notes?: string | null;
  /** Kroner; null clears it. */
  budget?: number | null;
  honoree_contact_uuids?: string[];
};

/** A new occasion (no uuid) or a change to one. Answers with the uuid. */
export const saveEvent = mutation({
  fn: async (v: { uuid?: string; values: EventValues }): Promise<string> => {
    if (!v.uuid) return (await apiSend('POST', '/gifts/events', v.values, GiftCreated)).uuid;
    await apiSend('PUT', `/gifts/events/${v.uuid}`, v.values);
    return v.uuid;
  },
  invalidates: () => [ALL, ['contacts']],
  silent: true
});

export const deleteEvent = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/gifts/events/${v.uuid}`),
  invalidates: () => [ALL, ['contacts']]
});

// ── Products ────────────────────────────────────────────────────────────────

export type ProductValues = {
  name?: string;
  description?: string | null;
  url?: string | null;
  image_url?: string | null;
  default_price?: number | null;
};

/** A new product (no uuid) or a change to one. Answers with the uuid. */
export const saveProduct = mutation({
  fn: async (v: { uuid?: string; values: ProductValues }): Promise<string> => {
    if (!v.uuid) {
      return (await apiSend('POST', '/gifts/products', v.values, GiftProductCreated)).product.uuid;
    }
    await apiSend('PUT', `/gifts/products/${v.uuid}`, v.values);
    return v.uuid;
  },
  invalidates: () => [ALL],
  silent: true
});

export const deleteProduct = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/gifts/products/${v.uuid}`),
  invalidates: () => [ALL]
});

/** A picture (a file or a photo from the camera) becomes the product's image. */
export const uploadProductImage = mutation({
  fn: (v: { uuid: string; file: File }) => {
    const form = new FormData();
    form.append('image', v.file);
    return apiSend('POST', `/gifts/products/${v.uuid}/image`, form, GiftImageSaved);
  },
  invalidates: () => [ALL]
});

export const addProductLink = mutation({
  fn: (v: { uuid: string; url: string; store_name?: string | null; price?: number | null }) =>
    apiSend(
      'POST',
      `/gifts/products/${v.uuid}/links`,
      { url: v.url, store_name: v.store_name ?? null, price: v.price ?? null },
      GiftIdCreated
    ),
  invalidates: () => [ALL],
  silent: true
});

export const removeProductLink = mutation({
  fn: (v: { id: number }) => apiSend('DELETE', `/gifts/products/links/${v.id}`),
  invalidates: () => [ALL]
});

// ── Wishlists ───────────────────────────────────────────────────────────────

export const createWishlist = mutation({
  fn: async (v: { contact_uuid: string; name: string }) =>
    (await apiSend('POST', '/gifts/wishlists', v, GiftCreated)).uuid,
  invalidates: () => [ALL],
  silent: true
});

export type WishValues = {
  title?: string;
  product_uuid?: string | null;
  priority?: number;
  notes?: string | null;
  is_fulfilled?: boolean;
};

/** A new wish (no id) or a change to one. */
export const saveWish = mutation({
  fn: async (v: { list: string; id?: number; values: WishValues }) => {
    if (v.id === undefined) {
      await apiSend('POST', `/gifts/wishlists/${v.list}/items`, v.values, GiftIdCreated);
    } else {
      await apiSend('PUT', `/gifts/wishlists/${v.list}/items/${v.id}`, v.values);
    }
  },
  invalidates: () => [ALL],
  silent: true
});

export const deleteWish = mutation({
  fn: (v: { list: string; id: number }) =>
    apiSend('DELETE', `/gifts/wishlists/${v.list}/items/${v.id}`),
  invalidates: () => [ALL]
});

// ── Share links ─────────────────────────────────────────────────────────────

/** A new link for these people's wishlists; answers with its uuid and token. */
export const createShare = mutation({
  fn: (v: { contact_uuids: string[] }) =>
    apiSend('POST', '/gifts/wishlist-shares', v, WishlistShareCreated),
  invalidates: () => [['gifts', 'shares']],
  silent: true
});

/** Whose lists a link shows; the link stays the same. */
export const updateShare = mutation({
  fn: (v: { uuid: string; contact_uuids: string[] }) =>
    apiSend('PUT', `/gifts/wishlist-shares/${v.uuid}`, { contact_uuids: v.contact_uuids }),
  invalidates: () => [['gifts', 'shares']]
});

/** The link stops working. */
export const deleteShare = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/gifts/wishlist-shares/${v.uuid}`),
  invalidates: () => [['gifts', 'shares']]
});
