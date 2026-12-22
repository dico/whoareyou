# Gifts

How the gift part of the app works now. Who may see a gift is in [security-access.md](security-access.md#gifts-are-secret-from-their-recipients), tables in [database.md](database.md#gift-tables), and endpoints in [api.md](api.md) (`/api/gifts`).

## Where the code is

- **Backend `domain/gifts/`:**
  - `service.ts` writes. `plan-writes.ts` and `recipients.ts` write the plan.
  - `queries.ts` reads. `planning.ts` builds the plan (pure rules, tested).
  - `access.ts`: who sees which gift.
  - `insight.ts`: the person page's gift card and history insights.
  - `notes.ts`: gift notes.
  - The product page scraper is in `routes/gifts.js`.
- **App `lib/domain/`:**
  - The plan: `GiftPlanner`, `PlanGrid`, `PlanRow`, `PlanDetail`, `PlanSteps`, `PlanBudget`, with the rules in `gift-plan.ts`.
  - Panels: `ProductPeek` (also opens a gift), `ProductHead`, `ProductParts`, `GiftFields`, `ProductShops`, `WishPeek`, `WishedBy`.
  - Sheets: `GiftSheet` (new gift and «Dupliser» only), `ProductSheet`, `SwapProductSheet`, `MergeProductSheet`, `EventSheet`, `WishSheet`, `WishlistShareSheet`.
  - The shopping list: `ShoppingList`, with the grouping in `shopping.ts`.
  - Others: `ProductPicker`, `GiftStatus`, `GiftHistory`, `PersonGifts`, `WishlistCard`, `PublicWishlist`, `GiftPrint`, `gift-export.ts`, `GiftsNav`.
  - Queries are in `lib/api/queries/gifts.ts`.
- **Events:** `gift.order.changed`, `gift.event.changed`, `gift.product.changed`, `gift.wishlist.changed`, `gift.share.changed` and `gift.note.changed`. Realtime makes everything under `['gifts']` stale, and does not say which person a change is about (that would leak a surprise).

## Concepts

- **Gift** (`gift_orders`). `order_type` is `outgoing` («Vi gir», tab Gitt) or `incoming` («Vi får», tab Fått). Givers and receivers are people or groups (`gift_order_participants`).
- **Everything is a product.** A typed title gets the product with that name, or a new one, when the gift or wish is saved. A product without its own price takes the last price paid («Sist betalt»).
- **An amount** (`gift_products.is_amount`, «Gaven er et beløp» in «Endre produkt»): money or a gift card. Each gift has its own amount, so the product has no price and no «Sist betalt», and a gift's price never falls back to the product's. A list that shows no price beside the gift shows it in the name: «Penger (1 000 kr)» (`giftLabel`). A typed gift «Penger 1000» or «Gavekort 500 kr» is the amount product with that price (`splitAmount`, server side); without «kr» the name must already be an amount product, so «Lego 42100» stays a title. A number alone («300») in a quick gift field (Fått's «Gave», Gitt's) offers the amount products first, the most given at the top, «Penger (300 kr)», saved as «Penger 300» (`ProductPicker`, `GET /products?amount=1`): the owner types the amount first. Why: most received gifts are money, and the amount was hidden in the gift's panel (the owner, 20 Dec 2026). Migration 126 marked the products called Penger, Kontanter or …gavekort….
- **«Dere»** (us) are the household's members (`tenant_members`, also children without login). A gift is «fra dere» when it is outgoing or a member is a giver. A new outgoing gift is from all members until changed.
- **Occasion** (`gift_events`): jul, a birthday and so on, with honorees and an optional `budget`. A received gift gets the occasion's date.
  - A birthday or a wedding must have its honorees («Hvem gjelder det?»); Christmas has none.
  - **Retning** (`directions`) decides the plan's tabs (the owner's decision): «Kun mottatte gaver» has only Fått (no list, no budget, no «Ta med fra tidligere år»), «Kun gitte gaver» has Gitt and Forslag, «Både gi og motta» all three. A birthday or a wedding starts as «Kun mottatte gaver».
- **Recipient row** (`gift_event_recipients` + `_members`). One row per recipient on an occasion: one person, or a couple or group as one, with its own budget. An old gift without a row shows as a recipient from who the gift is for, and gets a row when something changes.
- **Gift note** (`gift_notes`, «Gavenotat om Aud»). Sizes, likes, what they have. It is per person or group and kept from year to year, separate from the contact note.
  - It shows in the plan and on the person's gift card.
  - It is never shown to the person it is about, nor to a group's current members.
  - It follows the person's visibility, not gift secrecy.

## Statuses

`idea` Idé → `planned` Skal kjøpes → `reserved` Bestilt → `purchased` Kjøpt → `wrapped` Pakket → `given` Gitt. `cancelled` is hidden. The steps are `STEPS` in `planning.ts`.

- A recipient row's status is the lowest step among its gifts.
- **«Brukt»** (spent) counts gifts from Bestilt onward at this occasion.
- **«planlagt»** (the hatched part, «ca.») is gifts at Skal kjøpes.
- Ideas count in neither.
- The bar at the top of «Gitt» measures against the occasion's budget when it has one, else against the sum of the recipient rows' budgets (the owner's decision: a budget typed on the occasion is what the family means to spend, so the bar must show that). Each recipient row has its own budget; over a budget the number and bar turn amber.
- A gift without an occasion that moves a step gets the occasion and the row, so it stays on the plan.

## The plan

- **Addresses.** `/gifts` goes to the next occasion, `/gifts/events/<uuid>`, where the occasion's title has ⌄ to switch.
- **Navigation.** The sub-tabs are Anledninger, Ønskelister and Produkter. Inside an occasion the tabs are **Gitt | Fått | Forslag** (`?modus=forslag`). Old links (`?event=`, `/gifts/planning`, `?modus=ideer`) still work.
- **Gitt** is the list of what is to be bought and given:
  - Every gift in a recipient's row counts.
  - An empty row says «Ingen gave ennå» in red.
  - «+ Legg til produkt» opens the row with the cursor in «Legg til produkt (søk eller lim inn lenke)».
- **Who is on the plan:**
  - The recipient rows.
  - «Ta med fra tidligere år» lists everyone the household gave to in the last three years, latest first, with what they got. Add one with «Ta med», or all with «Ta med alle».
- **Removing a recipient** deletes only the gifts and ideas you can see. The others stay without a row (`recipient_id` NULL), and you are not told they exist.
- **Fått:**
  - Incoming gifts. The product is optional, and a photo is enough. They have no status (they are «Gitt»), so the gift's panel shows none.
  - The «Gave» field takes several gifts at once, separated by commas: «Penger 1000, Lego».
  - A card per household member (and the grown-ups together), each with «+ Legg til gave», and «Legg til mottaker» for someone else. An occasion with honorees (Teo's birthday) has only their card (one for a couple), first, and no «Legg til mottaker»: it is their day. Gifts someone else got there still show.
  - The giver is looked up among people and groups. An unknown name is stored as free text (`giver_name`) until it is linked.
  - A gift's ⋯ starts with «Legg til en gave til»: the card's row opens with the same givers (per giver: the same recipients) filled in, so the next gift groups with it. «Fra» is cleared after each save on purpose, so a new giver is never mixed up with the last one.
  - Never secret.
- **Forslag** (the idea bank, `ideaBank` in `planning.ts`):
  - Outgoing ideas with no recipient and no row, tied to the occasion they were made at (the owner's decision: «produkter knyttet til event», and «fra år til år»).
  - They show at that occasion and at every other of the same kind (`sameKind`): Christmas to Christmas, a birthday to the same person's birthdays. Never at another kind: Christmas ideas are not on Teo's birthday.
  - Ideas from before they had an occasion (`event_id` NULL) show at Christmas.
  - They are not gifts: they don't count in the budget, in «Brukt i N gaver» or in the product's history (the product says «Forslag til Jul 2026»).
  - «Gi til …» copies one to a recipient, and the idea stays.
  - «Skjul idéen» makes it private (only its maker sees it), and it is blurred with «Vis».
- **Blurring: only the household's gifts, never anyone else's** (the owner's decision, repeated many times; do not widen it).
  - Why: the app is the family's own and nobody outside the household uses it, and the gift list is not opened with other relatives in the room. The risk is a household member reading over your shoulder; on their own login they never see gifts for themselves (backend secrecy, [security-access.md](security-access.md#gifts-are-secret-from-their-recipients)).
  - Gifts for someone in the household (Innstillinger → Husstand) and private ideas are the secrets. Gifts for everyone else always show, at every level of the eye.
  - The eye by ⋯ (`secret.svelte.ts`) is about the secrets only and cycles Vis → Uskarpt → Skjul: «Vis» shows them, «Uskarpt» blurs them with a «Vis» each (the first level), «Skjul» removes the household's rows and the private ideas from the page.
- **The occasion's ⋯:**
  - «Last ned som CSV» and «Skriv ut», both with Gitt and Fått. Blurred gifts stay «Skjult gave» until shown.
- **Linking to a person.** `/gifts?person=<uuid>` (from the person's gift card) opens and highlights that person's row. If the person is not on the list, it opens their history with «Legg til på listen».
- **Phone menu.** In November and December the phone's bottom bar has Gaver instead of Minner (`inBottomBar` in `lib/domain/nav.ts`).

## The gift and product panel

A gift opens in the right panel together with its product (`ProductPeek` with `peekGift`). The panel is the same from the plan, Fått, the product's history and the person page.

1. **The product on top:**
   - Picture, price and «Brukt i N gaver».
   - «Endre produkt» and «Åpne produkt».
   - ⋯ with Bytt produkt, Slå sammen and Dupliser gaven.
   - A gift without a product has «Koble til produkt».
2. **«Gaven»:**
   - The gift's own fields, saved when they change («Lagret»).
   - The six steps, and «Slett gaven».
   - From an occasion, «Vi gir / Vi får» and «Anledning» are not shown.
   - A private gift says «Bare synlig for deg» with «Del med familien». New gifts are shared with the household by default.
3. **Folds** (`Fold`, open state remembered): Butikklenker, Historikk, Ønsket av, Lignende.

**«Dupliser»** opens `GiftSheet` as «Kopi av gaven»: same product, givers, recipients, occasion and price. A copy of a given gift starts as an idea again, and the note is not copied.

**Store links** (`gift_product_links`) are one list, with the product's own link first:

- **The top shop is where the product is bought.** It is the product's own link (`gift_products.url`, price `default_price`); the rest are ordered by `position`. A grip by ⋯ drags a shop up or down (pointer events, so a finger works too; ↑/↓ on the grip). Saving (`PUT /products/:uuid/shops`) swaps the moved shop's address and price with the product's own when it goes to the top. Why: the shopping list needs one shop per product, and the owner chooses it (12 Dec 2026).
- Each link has ⋯ with «Endre lenken» (address and price) and «Slett lenken».
- + adds a store. The price is read from the page by the server or the browser extension, and a new store gives its picture to a product without one.
- The scraper reads `og:` meta, `<meta name="og:…">` and JSON-LD.
- Only http(s) links are accepted; an address without a scheme gets `https://`.

## The shopping list

`/gifts/shopping`, tab «Handleliste», for the phone on a trip to town. One list for every occasion: what is left to buy does not depend on what it is for.

- **What is on it:** the family's gifts at «Skal kjøpes» (`GET /api/gifts/shopping`), at every occasion and none, that the caller may see. «Bestilt» is already bought online and is not on it; other errands are on the family's own to-do list, not here.
- **By shop:** each gift is under its product's top shop (see store links above), shops A–Z, «Uten butikk» last. Each shop shows how many are left and their sum.
- **A line is short:** a box, «2× Lego» (the same product for several people is one line) and the price. The name opens the gift's panel (one gift) or the product's (several): who it is for, the other shops.
- **Ticking** sets the line's gifts to «Kjøpt». The line stays struck through until the page is left, and unticking sets them back to «Skal kjøpes».
- **Gifts for the household** are blurred with «Vis», name and price together, and never merged with someone else's line; the shop's sum is left out while one is blurred. Only these: the occasion's eye («Uskarpt», «Skjul») does not count here, since the list must be readable in the shop and the eye is not on this page.

## Wishlists

- **Lists and wishes.** One list per family member. A wish is a product, and opens in `WishPeek` (product, wish notes, switches, «Oppfylt», who else wishes for it).
- **«Med på delte lenker»** (`on_shared_links`, default on). When off, the wish shows as «Bare hjemme»: the household sees it, the share link doesn't.
- **Fulfilled wishes.** A wish fulfilled through a gift points to it (`fulfilled_by_order_id`). Its mark follows the gift's secrecy date.
- **Bought by others.** Wishes others marked as bought are visible to the list's owner only behind «Vis det som er kjøpt» (off by default).
- **Share links** (`/w/<token>`, `wishlist_shares`):
  - You choose whose lists to share, and can add a note («Delt med bestemor») that only the household sees.
  - Anyone in the household can stop sharing.
  - The public page is read-only: no fulfilled wishes, only the product's own picture, `noindex` and `no-referrer`.
- **In the family portal** a guest may see their people's lists, drawn as the share page draws them, and keep their own list (rights per guest, [portal.md](portal.md#rights-per-guest)). A wish a guest adds has `created_by` empty and a product of its own.

## The person page's gift card

- **When it shows** (`insight.ts`):
  - The person has gifts or wishes, or
  - the household gave them a gift in the last `GIVING_YEARS` (3) years and an occasion is less than `SIX_WEEKS` (42 days) away.
- **Occasions it counts.** Jul if they have had a Christmas gift before, a birthday if they have had a birthday gift before, and occasions where they are an honoree or have a gift planned.
- **History insights** are sent as data, and the app words them:
  - A word that recurs at the same kind of occasion («Lego», three Christmases).
  - The number of open wishes.
  - Wishes that resemble something they already got.
