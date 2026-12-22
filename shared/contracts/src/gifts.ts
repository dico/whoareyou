import { z } from 'zod';
import { Flag, isWebUrl, Timestamp } from './common.ts';
import { ContextLine, OptionalDate, OptionalText, PersonRef, Visibility } from './contacts.ts';

// ── Words ───────────────────────────────────────────────────────────────────

export const GiftStatus = z.enum(['idea', 'planned', 'reserved', 'purchased', 'wrapped', 'given', 'cancelled']);
export type GiftStatus = z.infer<typeof GiftStatus>;

/** outgoing: the family gives. incoming: the family gets. */
export const GiftDirection = z.enum(['outgoing', 'incoming']);
export type GiftDirection = z.infer<typeof GiftDirection>;

export const GiftEventType = z.enum(['christmas', 'birthday', 'wedding', 'other']);
export type GiftEventType = z.infer<typeof GiftEventType>;

/** Which way gifts go at an occasion (a birthday is about gifts received). */
export const GiftEventDirections = z.enum(['both', 'incoming', 'outgoing']);
export type GiftEventDirections = z.infer<typeof GiftEventDirections>;

/** A DECIMAL(10,2) as MySQL sends it: '499.00'. */
export const Money = z.string();

// ── Writing ─────────────────────────────────────────────────────────────────
// Lenient like v1: blank means none, numbers may come as strings, and a value
// v1 ignored (an unknown direction) is still ignored. What comes out is clean.

const blankToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);

/** A price; '', 0 and null mean none (v1 stored `price || null`). */
const OptionalPrice = z.preprocess(
  (v) => (v === '' || v === null || v === 0 || v === '0' ? null : v),
  z.coerce.number().min(0).max(99_999_999).nullable()
);

/** uuids of people or groups; null means none. */
const Uuids = z.array(z.string().min(1).max(36)).max(500).nullable();

/** A uuid that may be cleared: '' and null mean none. */
const OptionalUuid = OptionalText(36);

const participants = {
  giver_uuids: Uuids.optional(),
  recipient_uuids: Uuids.optional(),
  giver_company_uuids: Uuids.optional(),
  recipient_company_uuids: Uuids.optional()
};

/** v2's plan (draft 03c): whose it is on the list, and an unlinked giver. */
const planFields = {
  /**
   * Old: picked among a recipient's ideas. Kept in the table, but the plan no longer reads it:
   * every gift on a row counts (12 Dec).
   */
  is_chosen: z.boolean().optional(),
  /** The recipient on the occasion's list (gift_event_recipients); '' and null clear it. */
  plan_recipient_uuid: OptionalUuid.optional(),
  /** A giver typed in «Fått» that is not a person or a group yet. */
  giver_name: OptionalText(200).optional()
};

/** POST /api/gifts/orders: a title, a product, or both. */
export const GiftOrderInput = z
  .object({
    title: OptionalText(300).optional(),
    product_uuid: OptionalUuid.optional(),
    event_uuid: OptionalUuid.optional(),
    status: z.preprocess(blankToUndefined, GiftStatus.optional()),
    order_type: z.preprocess(blankToUndefined, GiftDirection.optional()),
    price: OptionalPrice.optional(),
    currency_code: OptionalText(3).optional(),
    notes: OptionalText(65_000).optional(),
    visibility: z.preprocess(blankToUndefined, Visibility.optional()),
    /** v2: the wish this idea was chosen from. */
    wishlist_item_id: z.coerce.number().int().positive().optional(),
    ...planFields,
    ...participants
  })
  .refine((o) => o.title || o.product_uuid, { path: ['title'], message: 'Required' });
export type GiftOrderInput = z.infer<typeof GiftOrderInput>;

/** PUT /api/gifts/orders/:uuid: only what is sent changes; any participant list replaces them all. */
export const GiftOrderPatch = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  product_uuid: OptionalUuid.optional(),
  event_uuid: OptionalUuid.optional(),
  status: z.preprocess(blankToUndefined, GiftStatus.optional()),
  order_type: z.preprocess(blankToUndefined, GiftDirection.optional()),
  price: OptionalPrice.optional(),
  notes: OptionalText(65_000).optional(),
  visibility: z.preprocess(blankToUndefined, Visibility.optional()),
  ...planFields,
  ...participants
});
export type GiftOrderPatch = z.infer<typeof GiftOrderPatch>;

// ── v2: the plan's recipients and «Fått» (draft 03c) ────────────────────────

const RecipientFields = {
  contact_uuids: Uuids.optional(),
  company_uuids: Uuids.optional(),
  /** A name for the recipient («Lærerne i 3B»); without it the members' names are used. */
  label: OptionalText(200).optional(),
  /** Kroner; '', 0 and null mean none. */
  budget: OptionalPrice.optional(),
  /** About this occasion only («Sendt i posten 5. des.»). */
  comment: OptionalText(65_000).optional()
};

/** One recipient on an occasion's list: people, groups, a name, or a mix. */
export const RecipientInput = z
  .object(RecipientFields)
  .refine((r) => r.contact_uuids?.length || r.company_uuids?.length || r.label, {
    path: ['contact_uuids'],
    message: 'Required'
  });
export type RecipientInput = z.infer<typeof RecipientInput>;

/** POST /api/gifts/events/:uuid/recipients: one or more («Ta med fra Jul 2025»). */
export const RecipientsInput = z.object({ recipients: z.array(RecipientInput).min(1).max(200) });
export type RecipientsInput = z.infer<typeof RecipientsInput>;

/** PUT /api/gifts/recipients/:uuid: only what is sent changes; a member list replaces the members. */
export const RecipientPatch = z.object(RecipientFields);
export type RecipientPatch = z.infer<typeof RecipientPatch>;

export const RecipientsCreated = z.object({ uuids: z.array(z.string()) });
export type RecipientsCreated = z.infer<typeof RecipientsCreated>;

/**
 * POST /api/gifts/events/:uuid/received: what the family got, written fast while presents are
 * opened. One gift per title, from one giver to the family members in recipient_uuids. A title
 * may be empty when a photo follows. The giver is people or groups, or `giver_text`, which the
 * server matches to someone (or keeps as a name to link later). `product_uuid`: the gift is
 * that product (picked in the «Gave» field).
 */
export const ReceivedInput = z.object({
  titles: z.array(z.string().trim().max(300)).min(1).max(50),
  recipient_uuids: z.array(z.string().min(1).max(36)).max(50),
  giver_text: OptionalText(200).optional(),
  giver_uuids: Uuids.optional(),
  giver_company_uuids: Uuids.optional(),
  product_uuid: z.string().min(1).max(36).optional()
});
export type ReceivedInput = z.infer<typeof ReceivedInput>;

/** The new gifts, and whether the giver was found (people or groups) or kept as typed. */
export const ReceivedCreated = z.object({ uuids: z.array(z.string()), linked: z.boolean() });
export type ReceivedCreated = z.infer<typeof ReceivedCreated>;

/** PUT /api/gifts/events/:uuid/givers: a typed giver becomes people or groups on all their gifts. */
export const GiverLinkInput = z.object({
  giver_name: z.string().trim().min(1).max(200),
  giver_uuids: Uuids.optional(),
  giver_company_uuids: Uuids.optional()
});
export type GiverLinkInput = z.infer<typeof GiverLinkInput>;

/** POST /api/gifts/products/:uuid/merge: this product's gifts, wishes and links move to `into_uuid`. */
export const ProductMergeInput = z.object({ into_uuid: z.string().min(1).max(36) });
export type ProductMergeInput = z.infer<typeof ProductMergeInput>;

/** PATCH /api/gifts/orders/:uuid/status */
export const GiftStatusPatch = z.object({ status: GiftStatus });
export type GiftStatusPatch = z.infer<typeof GiftStatusPatch>;

/** A direction v1 does not know is ignored, as v1 did. */
const KnownDirections = z.preprocess(
  (v) => (GiftEventDirections.safeParse(v).success ? v : undefined),
  GiftEventDirections.optional()
);

/** POST /api/gifts/events. honoree_contact_uuid is v1's single honoree. */
export const GiftEventInput = z.object({
  name: z.string().trim().min(1).max(200),
  event_type: z.preprocess(blankToUndefined, GiftEventType.optional()),
  event_date: OptionalDate.optional(),
  notes: OptionalText(65_000).optional(),
  directions: KnownDirections,
  /** What the family means to spend on gifts, in kroner; '', 0 and null mean none. */
  budget: OptionalPrice.optional(),
  honoree_contact_uuid: OptionalUuid.optional(),
  honoree_contact_uuids: Uuids.optional()
});
export type GiftEventInput = z.infer<typeof GiftEventInput>;

/** PUT /api/gifts/events/:uuid */
export const GiftEventPatch = GiftEventInput.extend({
  name: z.string().trim().min(1).max(200).optional()
});
export type GiftEventPatch = z.infer<typeof GiftEventPatch>;

/** A typed shop address without a scheme («komplett.no/…») gets https:// in front. */
const withScheme = (s: string) => (/^[a-z][a-z0-9+-]*:/i.test(s) ? s : `https://${s}`);

/**
 * A link to a shop or a product page, which others open: http(s) only (javascript: and
 * the like are refused, 400). Empty is none.
 */
export const ShopUrl = OptionalText(2048)
  .transform((s) => (s ? withScheme(s) : null))
  .refine((s) => s === null || isWebUrl(s), 'Not a web address');

/** POST /api/gifts/products */
export const GiftProductInput = z.object({
  name: z.string().trim().min(1).max(300),
  description: OptionalText(65_000).optional(),
  url: ShopUrl.optional(),
  image_url: OptionalText(2048).optional(),
  default_price: OptionalPrice.optional(),
  currency_code: OptionalText(3).optional(),
  /** «Gaven er et beløp» (money, a gift card): each gift has its own amount. */
  is_amount: z.boolean().optional()
});
export type GiftProductInput = z.infer<typeof GiftProductInput>;

/** PUT /api/gifts/products/:uuid */
export const GiftProductPatch = GiftProductInput.partial();
export type GiftProductPatch = z.infer<typeof GiftProductPatch>;

/** POST /api/gifts/products/:uuid/links */
export const GiftProductLinkInput = z.object({
  store_name: OptionalText(200).optional(),
  url: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .transform(withScheme)
    .refine(isWebUrl, 'Not a web address'),
  price: OptionalPrice.optional()
});
export type GiftProductLinkInput = z.infer<typeof GiftProductLinkInput>;

/**
 * PUT /api/gifts/products/:uuid/shops: every shop of the product, in the order wanted. 'own' is
 * the product's own link, a number a link's id. The first becomes the product's own link and
 * price: the shop the product is bought at (the shopping list).
 */
export const ShopOrderInput = z.object({
  order: z.array(z.union([z.literal('own'), z.number().int().positive()])).min(1).max(100)
});
export type ShopOrderInput = z.infer<typeof ShopOrderInput>;

/** POST /api/gifts/wishlists */
export const WishlistInput = z.object({
  contact_uuid: z.string().min(1),
  name: z.string().trim().min(1).max(200)
});
export type WishlistInput = z.infer<typeof WishlistInput>;

const Priority = z.preprocess(blankToUndefined, z.coerce.number().int().min(-1000).max(1000).optional());

/** POST /api/gifts/wishlists/:uuid/items */
export const WishlistItemInput = z.object({
  title: z.string().trim().min(1).max(300),
  product_uuid: OptionalUuid.optional(),
  priority: Priority,
  notes: OptionalText(65_000).optional(),
  /** On the shared links (/w/{token}); off: only for the household («bare hjemme»). Default on. */
  on_shared_links: z.boolean().optional()
});
export type WishlistItemInput = z.infer<typeof WishlistItemInput>;

/** PUT /api/gifts/wishlists/:uuid/items/:id */
export const WishlistItemPatch = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  priority: Priority,
  notes: OptionalText(65_000).optional(),
  on_shared_links: z.boolean().optional(),
  /** Another product; null: the product named by the title (a new one if there is none). */
  product_uuid: OptionalUuid.optional(),
  /** Truthy as v1 sends it (true, 1). */
  is_fulfilled: z.unknown().transform(Boolean).optional()
});
export type WishlistItemPatch = z.infer<typeof WishlistItemPatch>;

/**
 * PUT /api/gifts/notes: the gift note about a person or group («Gavenotat»), kept apart from
 * their contact note and for every occasion. Empty removes it.
 */
export const GiftNoteInput = z.object({
  type: z.enum(['contact', 'company']),
  uuid: z.string().min(1).max(36),
  note: OptionalText(5000).optional()
});
export type GiftNoteInput = z.infer<typeof GiftNoteInput>;

/**
 * POST and PUT /api/gifts/wishlist-shares: who the link covers, and a note for the household
 * («Delt med bestemor»). A PUT without `note` keeps the one there is.
 */
export const WishlistShareInput = z.object({
  contact_uuids: z.array(z.string().min(1).max(36)).min(1).max(200),
  note: OptionalText(200).optional()
});
export type WishlistShareInput = z.infer<typeof WishlistShareInput>;

// ── Reading (v1's routes) ───────────────────────────────────────────────────

/** A person or a group on a gift. */
export const GiftParticipant = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('contact'),
    uuid: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
    avatar: z.string().nullable()
  }),
  z.object({ type: z.literal('company'), uuid: z.string(), name: z.string(), avatar: z.string().nullable() })
]);
export type GiftParticipant = z.infer<typeof GiftParticipant>;

/** Someone an occasion is about (a birthday child, a couple). */
export const GiftHonoree = PersonRef.extend({ avatar: z.string().nullable() });
export type GiftHonoree = z.infer<typeof GiftHonoree>;

const people = { givers: z.array(GiftParticipant), recipients: z.array(GiftParticipant) };

const productColumns = {
  product_uuid: z.string().nullable(),
  product_name: z.string().nullable(),
  product_url: z.string().nullable(),
  product_image_url: z.string().nullable()
};

/** One gift in GET /api/gifts/orders. */
export const GiftOrder = z.object({
  uuid: z.string(),
  title: z.string(),
  status: GiftStatus,
  order_type: GiftDirection,
  price: Money.nullable(),
  currency_code: z.string(),
  visibility: Visibility,
  created_at: Timestamp,
  event_uuid: z.string().nullable(),
  event_name: z.string().nullable(),
  event_date: Timestamp.nullable(),
  ...productColumns,
  ...people
});
export type GiftOrder = z.infer<typeof GiftOrder>;

/** GET /api/gifts/orders?event_uuid&contact_uuid&status&type&limit */
export const GiftOrderList = z.object({ orders: z.array(GiftOrder) });
export type GiftOrderList = z.infer<typeof GiftOrderList>;

/** One occasion in GET /api/gifts/events. The honoree_* fields are v1's first honoree. */
export const GiftEventSummary = z.object({
  uuid: z.string(),
  name: z.string(),
  event_type: GiftEventType,
  event_date: Timestamp.nullable(),
  notes: z.string().nullable(),
  directions: GiftEventDirections,
  created_at: Timestamp,
  gift_count: z.number().int(),
  honorees: z.array(GiftHonoree),
  honoree_uuid: z.string().optional(),
  honoree_first_name: z.string().optional(),
  honoree_last_name: z.string().nullable().optional(),
  honoree_avatar: z.string().nullable().optional()
});
export type GiftEventSummary = z.infer<typeof GiftEventSummary>;

/** GET /api/gifts/events?year&type */
export const GiftEventList = z.object({ events: z.array(GiftEventSummary) });
export type GiftEventList = z.infer<typeof GiftEventList>;

/** GET /api/gifts/events/:uuid */
export const GiftEventDetail = z.object({
  event: z.object({
    uuid: z.string(),
    name: z.string(),
    event_type: GiftEventType,
    event_date: Timestamp.nullable(),
    notes: z.string().nullable(),
    directions: GiftEventDirections,
    honorees: z.array(GiftHonoree),
    /** v1's single honoree: the first. */
    honoree: GiftHonoree.nullable()
  }),
  gifts: z.array(
    z.object({
      uuid: z.string(),
      title: z.string(),
      status: GiftStatus,
      order_type: GiftDirection,
      price: Money.nullable(),
      currency_code: z.string(),
      notes: z.string().nullable(),
      visibility: Visibility,
      created_by: z.number().int(),
      created_at: Timestamp,
      ...productColumns,
      ...people
    })
  )
});
export type GiftEventDetail = z.infer<typeof GiftEventDetail>;

/** One product in GET /api/gifts/products. */
export const GiftProduct = z.object({
  uuid: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  url: z.string().nullable(),
  image_url: z.string().nullable(),
  default_price: Money.nullable(),
  currency_code: z.string(),
  /** «Gaven er et beløp» (money, a gift card): shown with each gift's amount, no last_price. */
  is_amount: Flag.default(false),
  created_at: Timestamp,
  /** In the list: how many gifts (that you may see) are this product. */
  gift_count: z.number().int().optional(),
  /** In the list, without a default_price: what the newest gift with a price cost. */
  last_price: Money.optional()
});
export type GiftProduct = z.infer<typeof GiftProduct>;

/** GET /api/gifts/products?search&limit */
export const GiftProductList = z.object({ products: z.array(GiftProduct) });
export type GiftProductList = z.infer<typeof GiftProductList>;

/** POST /api/gifts/products */
export const GiftProductCreated = z.object({
  product: GiftProduct.pick({ uuid: true, name: true, default_price: true, url: true, image_url: true })
});
export type GiftProductCreated = z.infer<typeof GiftProductCreated>;

export const GiftProductLink = z.object({
  id: z.number().int(),
  store_name: z.string().nullable(),
  url: z.string(),
  price: Money.nullable()
});
export type GiftProductLink = z.infer<typeof GiftProductLink>;

/** GET /api/gifts/products/:uuid: the product, where to buy it, who got it and who wishes for it. */
export const GiftProductDetail = z.object({
  product: GiftProduct.omit({ created_at: true }),
  links: z.array(GiftProductLink),
  orders: z.array(
    z.object({
      uuid: z.string(),
      title: z.string(),
      status: GiftStatus,
      order_type: GiftDirection,
      price: Money.nullable(),
      notes: z.string().nullable(),
      /** With giver_name: what the gift's sheet needs to open the gift from the product. */
      visibility: Visibility,
      giver_name: z.string().nullable(),
      created_at: Timestamp,
      event_uuid: z.string().nullable(),
      event_name: z.string().nullable(),
      event_date: Timestamp.nullable(),
      ...people
    })
  ),
  wishlist_items: z.array(
    z.object({
      /** The wish and its list, to open it (WishPeek). */
      id: z.number().int(),
      wishlist_uuid: z.string(),
      title: z.string(),
      notes: z.string().nullable(),
      is_fulfilled: Flag,
      contact_uuid: z.string(),
      first_name: z.string(),
      last_name: z.string().nullable(),
      avatar: z.string().nullable().optional()
    })
  )
});
export type GiftProductDetail = z.infer<typeof GiftProductDetail>;

/** One wishlist in GET /api/gifts/wishlists. */
export const Wishlist = z.object({
  uuid: z.string(),
  name: z.string(),
  is_default: Flag,
  visibility: z.enum(['shared', 'private']),
  created_at: Timestamp,
  contact_uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  item_count: z.number().int()
});
export type Wishlist = z.infer<typeof Wishlist>;

/** GET /api/gifts/wishlists?contact_uuid */
export const WishlistList = z.object({ wishlists: z.array(Wishlist) });
export type WishlistList = z.infer<typeof WishlistList>;

export const WishlistItem = z.object({
  id: z.number().int(),
  title: z.string(),
  priority: z.number().int(),
  notes: z.string().nullable(),
  is_fulfilled: Flag,
  /** On the shared links; off: only for the household («bare hjemme»). */
  on_shared_links: Flag.default(true),
  /**
   * On the caller's own list, asked for with ?bought=1: marked as bought by someone else, by
   * hand. Shown so, but the caller cannot change the mark.
   */
  bought_by_other: z.boolean().optional(),
  product_uuid: z.string().nullable(),
  product_url: z.string().nullable(),
  product_image_url: z.string().nullable(),
  default_price: Money.nullable(),
  product_description: z.string().nullable()
});
export type WishlistItem = z.infer<typeof WishlistItem>;

/**
 * GET /api/gifts/wishlists/:uuid: open wishes first, by priority. On the caller's own list a
 * wish someone else got for them looks open; ?bought=1 shows those marked by hand (no gift).
 */
export const WishlistDetail = z.object({
  wishlist: z.object({
    uuid: z.string(),
    name: z.string(),
    contact_uuid: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable()
  }),
  items: z.array(WishlistItem)
});
export type WishlistDetail = z.infer<typeof WishlistDetail>;

/** GET /api/gifts/wishlist-shares */
export const WishlistShareList = z.object({
  shares: z.array(
    z.object({
      uuid: z.string(),
      token: z.string(),
      /** Who got the link, for the household only (never on the public page). */
      note: z.string().nullable(),
      created_at: Timestamp,
      contacts: z.array(PersonRef)
    })
  )
});
export type WishlistShareList = z.infer<typeof WishlistShareList>;

/** POST /api/gifts/orders, /events and /wishlists answer with the new uuid. */
export const GiftCreated = z.object({ uuid: z.string() });
export type GiftCreated = z.infer<typeof GiftCreated>;

/** POST of a wish or a shop link answers with its id. */
export const GiftIdCreated = z.object({ id: z.number().int() });
export type GiftIdCreated = z.infer<typeof GiftIdCreated>;

/** POST /api/gifts/products/:uuid/image */
export const GiftImageSaved = z.object({ image_url: z.string() });
export type GiftImageSaved = z.infer<typeof GiftImageSaved>;

/** GET /api/gifts/products/scrape?url: what a shop's page says about the product. */
export const ProductScrape = z.object({
  url: z.string(),
  title: z.string(),
  image_url: z.string(),
  price: z.number().nullable(),
  description: z.string().optional(),
  /** The shop showed a bot check instead of the page. */
  blocked: z.boolean().optional()
});
export type ProductScrape = z.infer<typeof ProductScrape>;

/** POST /api/gifts/wishlist-shares */
export const WishlistShareCreated = z.object({ uuid: z.string(), token: z.string() });
export type WishlistShareCreated = z.infer<typeof WishlistShareCreated>;

/** One open wish on a shared link's page. Pictures are under /api/public or a shop's. */
export const PublicWish = z.object({
  id: z.number().int(),
  title: z.string(),
  /** The wish's note, or else the product's description. */
  description: z.string().nullable(),
  /** The shop's page (http or https only). */
  url: z.string().nullable(),
  price: Money.nullable(),
  image: z.string().nullable()
});
export type PublicWish = z.infer<typeof PublicWish>;

export const PublicWishPerson = z.object({
  first_name: z.string(),
  last_name: z.string().nullable(),
  avatar: z.string().nullable(),
  items: z.array(PublicWish)
});
export type PublicWishPerson = z.infer<typeof PublicWishPerson>;

/**
 * GET /api/public/wishlists/:token, without a login: whose lists the link covers and their
 * open wishes. Wishes that came true are left out, so the link never shows what was bought,
 * and so are wishes kept for the household (on_shared_links off).
 */
export const PublicWishlist = z.object({ people: z.array(PublicWishPerson) });
export type PublicWishlist = z.infer<typeof PublicWishlist>;

/** One member in GET /api/auth/household: the family, for «fra dere» in the gift forms. */
export const FamilyMember = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  linked_contact_uuid: z.string().nullable(),
  avatar: z.string().nullable()
});
export type FamilyMember = z.infer<typeof FamilyMember>;

/** GET /api/auth/household */
export const FamilyMembers = z.object({ members: z.array(FamilyMember) });
export type FamilyMembers = z.infer<typeof FamilyMembers>;

// ── v2: planning and history (domain/gifts/planning.ts) ─────────────────────
// Dates here are calendar days, YYYY-MM-DD.

/** An occasion on the plan and in the picker. */
export const GiftOccasion = z.object({
  uuid: z.string(),
  name: z.string(),
  event_type: GiftEventType,
  date: z.string().nullable(),
  directions: GiftEventDirections,
  honorees: z.array(GiftHonoree),
  /** What the family means to spend on gifts here; null when no budget is set. */
  budget: Money.nullable()
});
export type GiftOccasion = z.infer<typeof GiftOccasion>;

/** A gift as the plan and the history show it. */
export const GiftCard = z.object({
  uuid: z.string(),
  title: z.string(),
  status: GiftStatus,
  order_type: GiftDirection,
  price: Money.nullable(),
  /** The product's picture. */
  image: z.string().nullable(),
  product_uuid: z.string().nullable(),
  /** The product is an amount (money, a gift card): the title is shown with the price. */
  amount: z.boolean().default(false),
  event_uuid: z.string().nullable(),
  /** Chosen from the recipient's wishlist. */
  from_wishlist: z.boolean(),
  /** Given by the family («fra dere»): outgoing, or a family member among the givers. */
  ours: z.boolean(),
  notes: z.string().nullable(),
  visibility: Visibility,
  /** A giver typed in «Fått» that is not linked to a person or group yet. */
  giver_name: z.string().nullable(),
  /** The shop, from the product's link («xxl.no»). */
  shop: z.string().nullable(),
  ...people
});
export type GiftCard = z.infer<typeof GiftCard>;

/** Where a recipient's gifts are: nothing yet, or the step of the one furthest behind. */
export const PlanStep = z.enum(['none', 'idea', 'planned', 'reserved', 'purchased', 'wrapped', 'given']);
export type PlanStep = z.infer<typeof PlanStep>;

/**
 * A person or group in a recipient, with their gift note («Gavenotat», gift_notes: sizes, what
 * they like, for every occasion; never their contact note, and never shown to themselves).
 */
export const RecipientMember = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('contact'),
    uuid: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
    avatar: z.string().nullable(),
    notes: z.string().nullable()
  }),
  z.object({
    type: z.literal('company'),
    uuid: z.string(),
    name: z.string(),
    avatar: z.string().nullable(),
    notes: z.string().nullable()
  })
]);
export type RecipientMember = z.infer<typeof RecipientMember>;

/**
 * An earlier occasion with a recipient: what the family gave them, and what they gave. A gift
 * with a product has its uuid, so its name opens the product's panel.
 */
export const PastOccasion = z.object({
  name: z.string(),
  date: z.string().nullable(),
  gave: z.array(
    z.object({
      title: z.string(),
      price: Money.nullable(),
      product_uuid: z.string().nullable(),
      /** Money or a gift card: the price is shown with it. */
      amount: z.boolean().default(false)
    })
  ),
  got: z.array(
    z.object({
      title: z.string(),
      price: Money.nullable().default(null),
      to: z.array(z.string()),
      product_uuid: z.string().nullable(),
      amount: z.boolean().default(false)
    })
  )
});
export type PastOccasion = z.infer<typeof PastOccasion>;

/** One recipient on the plan. */
export const PlanRecipient = z.object({
  /** The uuid, or for someone only found on gifts (no list row yet) «v:» and their uuids. */
  key: z.string(),
  /** null until the recipient is on the list (from v1, or a gift added for someone new). */
  uuid: z.string().nullable(),
  label: z.string().nullable(),
  members: z.array(RecipientMember),
  /** How you know them, for a recipient who is one person. */
  context: ContextLine.nullable(),
  budget: Money.nullable(),
  comment: z.string().nullable(),
  /** Their gifts at the occasion and loose ones (no occasion yet), oldest first. All count. */
  gifts: z.array(GiftCard),
  status: PlanStep,
  /** Kroner: gifts ordered or further on (Brukt), and gifts still at «Idé» (planned). */
  spent: z.number(),
  planned: z.number(),
  /** Open wishes on their wishlists. */
  wishes: z.number().int(),
  /** The family member among them, who cannot see their gifts until given. */
  hidden_from: z.string().nullable(),
  /** Earlier occasions, latest first. */
  past: z.array(PastOccasion)
});
export type PlanRecipient = z.infer<typeof PlanRecipient>;

/** A family member, for «Fått». Adults have a login; children usually do not. */
export const GiftFamilyPerson = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  avatar: z.string().nullable(),
  adult: z.boolean()
});
export type GiftFamilyPerson = z.infer<typeof GiftFamilyPerson>;

/** missing: nothing yet. idea: only ideas or reserved. ready: bought, wrapped or given. */
export const PlanState = z.enum(['missing', 'idea', 'ready']);
export type PlanState = z.infer<typeof PlanState>;

/** Someone on the plan. */
export const PlanPerson = z.object({
  person: GiftHonoree,
  state: PlanState,
  /** This occasion's gifts for them, and loose ideas (no occasion yet). */
  gifts: z.array(GiftCard),
  /** What the family gave them at the same kind of occasion before. */
  last: z.object({ title: z.string(), date: z.string().nullable() }).nullable(),
  /** Open wishes on their wishlists. */
  wishes: z.number().int()
});
export type PlanPerson = z.infer<typeof PlanPerson>;

/** GET /api/gifts/planning?event=<uuid>: the next occasion when left out. */
/**
 * GET /api/gifts/planning/earlier?event=<uuid>: everyone the family gave a gift to in the
 * three years before the occasion, for «Ta med fra tidligere år» (latest first). Gifts with
 * no occasion count too; ideas never bought do not.
 */
export const EarlierRecipient = z.object({
  /** «v:» and the members' keys, as for a recipient not on a list. */
  key: z.string(),
  members: z.array(RecipientMember),
  /** What they got, latest first: the occasion's name, or null for a gift with none. */
  gave: z.array(z.object({ occasion: z.string().nullable(), date: z.string(), title: z.string() })),
  /** Their budget at the latest occasion where they had one on the list. */
  budget: Money.nullable()
});
export type EarlierRecipient = z.infer<typeof EarlierRecipient>;
export const EarlierRecipients = z.object({ recipients: z.array(EarlierRecipient) });
export type EarlierRecipients = z.infer<typeof EarlierRecipients>;

export const GiftPlanning = z.object({
  occasion: GiftOccasion.nullable(),
  /** Every occasion, latest date first, for the picker. */
  occasions: z.array(GiftOccasion),
  people: z.array(PlanPerson),
  /** What the family got at this occasion. */
  received: z.array(GiftCard),
  totals: z.object({
    people: z.number().int(),
    ready: z.number().int(),
    ideas: z.number().int(),
    missing: z.number().int(),
    /** Sum of bought, wrapped and given gifts, in kroner. */
    spent: z.number()
  }),
  /** v2's list (draft 03c): the recipients, in their order. */
  recipients: z.array(PlanRecipient),
  /** Ideas for the occasion with no recipient («Felles idéer»). */
  shared_ideas: z.array(GiftCard),
  /** The household, for «Fått». */
  family: z.array(GiftFamilyPerson),
  /** The same kind of occasion before this one, for «Ta med fra …». */
  previous: GiftOccasion.nullable(),
  /** Kroner, over the recipients: their budgets, Brukt, and gifts not ordered yet. */
  money: z.object({ budget: z.number(), spent: z.number(), planned: z.number() })
});
export type GiftPlanning = z.infer<typeof GiftPlanning>;

/** A gift on the shopping list: `shop` is where to buy it (the product's own link). */
export const ShoppingGift = GiftCard.extend({
  /** Its occasion; null for a gift with no occasion yet. */
  event_name: z.string().nullable(),
  /** The household member it is for (blurred on the screen until «Vis»), else null. */
  hidden_from: z.string().nullable()
});
export type ShoppingGift = z.infer<typeof ShoppingGift>;

/** GET /api/gifts/shopping: the family's gifts at «Skal kjøpes», at every occasion. */
export const ShoppingList = z.object({ gifts: z.array(ShoppingGift) });
export type ShoppingList = z.infer<typeof ShoppingList>;

/** Gifts at one occasion, or registered on one day when there was none. */
export const HistoryGroup = z.object({
  occasion: GiftOccasion.pick({ uuid: true, name: true, event_type: true }).nullable(),
  date: z.string(),
  gifts: z.array(GiftCard)
});
export type HistoryGroup = z.infer<typeof HistoryGroup>;

/** An open wish on the person's wishlists (fulfilled ones are left out). */
export const HistoryWish = z.object({
  id: z.number().int(),
  wishlist_uuid: z.string(),
  title: z.string(),
  notes: z.string().nullable(),
  priority: z.number().int(),
  image: z.string().nullable(),
  product_uuid: z.string().nullable(),
  price: Money.nullable(),
  /** The gift chosen from this wish, if the caller can see it. */
  chosen: z.string().nullable(),
  /** A gift they already got that looks like it. */
  similar: z.object({ title: z.string(), occasion: z.string().nullable(), date: z.string() }).nullable()
});
export type HistoryWish = z.infer<typeof HistoryWish>;

/** What the history notices, as data; the app puts it into words. */
export const GiftInsight = z.object({
  /** A word the family's last gifts at the same kind of occasion share: Lego, three Christmases running. */
  repeated: z.object({ word: z.string(), times: z.number().int(), event_type: GiftEventType }).nullable(),
  /** Open wishes nobody has picked yet. */
  open_wishes: z.number().int()
});
export type GiftInsight = z.infer<typeof GiftInsight>;

/** The near occasion that puts the gift card on the person page. */
export const NearOccasion = z.object({
  kind: z.enum(['christmas', 'birthday', 'event']),
  /** The event's name, for kind event. */
  name: z.string().nullable(),
  date: z.string(),
  days: z.number().int()
});
export type NearOccasion = z.infer<typeof NearOccasion>;

/** GET /api/gifts/history/:contactUuid: what they got and gave, and from whom. */
export const GiftHistory = z.object({
  person: GiftHonoree.extend({
    birth_day: z.number().int().nullable(),
    birth_month: z.number().int().nullable(),
    birth_year: z.number().int().nullable(),
    context: ContextLine.nullable()
  }),
  received: z.array(HistoryGroup),
  given: z.array(HistoryGroup),
  /** Ideas and gifts on the way for them, not given yet. */
  planned: z.array(GiftCard),
  wishes: z.array(HistoryWish),
  insight: GiftInsight,
  /** Gifts they have been given, and the first year. */
  count: z.number().int(),
  since: z.number().int().nullable(),
  occasion: NearOccasion.nullable(),
  /** The gift note about them («Gavenotat»); null for the caller's own contact. */
  note: z.string().nullable().default(null)
});
export type GiftHistory = z.infer<typeof GiftHistory>;
