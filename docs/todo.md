# TODO

Open work only. When something is done, delete it here and describe the result in the area's doc. Older design notes (photo book, portal notifications) are in git: `git show f59ab70:docs/todo.md`.

## From the owner (open)

- **Gifts: a list to take to the shops (sketch first).** Planning works on a PC, but there is no compact view of all recipients and what to buy when out shopping.
- **Gifts, Fått: «Legg til en gave til» from the same givers.** After a gift is saved, the next one needs «Fra» typed again before it groups with the first (e.g. Synnøve og Magne Stjern: Penger, then one more). Suggested: a «+ Gave» action on the giver group (or ⋯ on the gift) that opens the quick row with «Fra» filled in; alternatively keep «Fra» after saving (offered on 20 Dec, not decided). The quick row is in `ReceivedNotes`.
- **Forms: errors for fields the form doesn't show.** When the server answers with `fields` for a field the form has no input for (e.g. `contact_uuid`), nothing is shown. About 12 forms. Fix it once, in `Field`/`FormError` handling, not per form.
- **Cleanup → Relasjoner suggests a wrong «Snu» on some «Middels» rows.** Check the rule against the real data. The 20 «Høy» rows are right.
- **Relationships: Agnes Andresen is stored as Robert's grandchild,** but is probably his grandmother. Check her, and whether others in the same branch are reversed (owner verifies in the browser).
- **Browser extension: fill in contacts from LinkedIn and Facebook.** Built, and the owner is testing it. Next: more fields per site, and the profile picture from Facebook in full size (it fetches a small one now; find out whether the page offers a larger URL).
- **Photos: tag people in a photo (sketch first).** One photo, many people, stored once.
  - **Tags:** click a spot on a photo and draw a box, as Facebook did. A tag is a contact, or free text for anything else. Found faces are not needed.
  - **Profile pictures:** a couple's or family photo can be the profile picture of several people. Each person gets their own crop (their tag's box), and the photo is not uploaded again for each.
  - **Post photos:** the photos in a post (a birthday) can be tagged too, so they can be found from the person's page.
  - **On the person page:** keep the two apart. The profile pictures come first in the viewer, and the photos the person is tagged in come after them (or in a view of their own).
- **Bug: «Bor» lists people who live elsewhere.** Elise Tetlimo's address is in Leksvik; ⌄ on it lists Bjørnar, Jøran, Frøya and Jesper, who all live at Bjørnar's address in Stadsbygd (where Elise shows up too). Check what the list is built from (same address, or the household/partner).
- **«Familie» reaches too far.** Distant relatives added from Facebook to understand the tree (Helge John Talmo: uncle of Kristine Riibe, mother of Ørjan, Robert's nephew) count as family: the «Familie» tag in Personer, and the «… i familien mangler bursdag» card on Hjem. Limit what counts as family to a few steps from the household (find the rule, e.g. parents, siblings, grandparents, aunts and uncles, cousins, nieces and nephews, and partners of those). Anyone further out counts only when someone follows them or turns on notices for them (as today, per person).
- **Bug: an Instagram link is labelled «Facebook».** Elise Tetlimo's contact info shows instagram.com/… with «Facebook» under it (and both have the plain @ icon). Find out whether the label is stored wrong (the browser extension, or an import) or drawn wrong, then name the site from the address (instagram.com → Instagram) and fix the stored rows.
- **Addresses: one place to manage a person's addresses (sketch first).** Today «Rediger» has no address, ⋯ has «Legg til adresse» (all typed again) and «Finn adresse og telefon», and a wrong address is hard to change or delete.
  - **A large sheet:** the person's addresses on the left (current, then earlier ones), the chosen address on the right (fields, map) with its tools: change, delete, end it. «Finn adresse» (1881) lives here too.
  - **History stays:** a move adds an address and keeps the old one, so you can see who lived where (v1 did this).
  - **Quick pick:** «Samme adresse som …» a partner, spouse or someone else in the household.
  - **Kind and dates are optional:** one primary home, plus e.g. a commuter flat or a second home (a tag). Move-in and move-out dates are rarely known, so neither is required.
- **Person page: drop a photo straight on the profile picture.** Today the picture must be opened first (`ProfilePhotos`, which already takes a dropped file). Dropping on the large avatar in the page header should do the same: upload and make it the profile picture.
- **Later:** a plain shopping list (groceries). Not discussed yet, and not the same as the gift list.

## Later (phase 8: pages that went with v1)

The data and API are still there. Only the app pages are missing.

- **Family portal.** The pages and the admin page exist ([portal.md](portal.md)); on in dev, off in prod (`PORTAL_ENABLED`) until the owner has tried it.
  - Next, as the owner tries it with a guest (Teo): per-guest rights (timeline, wishlists, family tree), wishlists for the children a guest may see (with the gift secrecy of share links), a family tree of the guest's people only, push (`portal_push_subscriptions`), and the «add to home screen» banner v1 had.
  - **Polish (owner, 21 Dec):**
    - Narrower posts on desktop; the feed now fills the page's full width.
    - Phone: the bottom bar with the menu is missing, and the feed scrolls sideways (something is wider than the screen).
    - One feed for everyone the guest may see, instead of choosing a person with the chips at the top. Each post already says who it is about; the chips could stay as a filter.
  - **Wishlists and the portal belong together.** «Del ønskelister med lenke» (a plain link, no login) must stay, for those who only want the list. A guest's wishlists in the portal and those links should share one design, and one setting for whose lists someone may see, so the two don't drift apart.
  - **Rights that let a guest take part (look into it, not decided).** A child like Teo may start with the portal only, not the whole app:
    - **Own wishes:** a right to add and change their own wishlist from the portal. The gift secrecy must hold: the guest never sees who bought what.
    - **Posts:** guests can already write posts and comments. Check that a photo a guest posts (Teo, or a grandparent) shows up on the info screen (`/settings/signage`, `domain/signage`, which picks posts by `visibility`), and decide whether it should.
- **Photo book.** A print-ready PDF of timeline posts. The API (`/api/books`) and the saved books exist.
  - Next: the pages in v2, then server-side PDF (Puppeteer), then print profiles (Blurb, Bokfabrikken).
- **MomentGarden import** (ZIP). The API (`/api/import`) exists, admin only. See [integrations.md](integrations.md).
- **GEDCOM import and export.**
  - Import: upload a .ged file (e.g. from TNG sites), see who is in it and who you already have, and tick who and what to bring in. No duplicates; uncertain matches become suggestions.
  - Export: the tree as .ged.
- **Network view as a node graph.** The tree's «Nettverk» view was removed (one flat row said nothing). The selection code (`view 'network'` in `lib/domain/tree.ts`) is still there.
- **Print the family tree.** What is on screen, with choices for node content and relations, on one sheet or tiled across several. Discuss the details with the owner first.

## Product

- **Composer: date from photo EXIF before publishing.** Read `DateTimeOriginal` in the browser when files are added, and pre-fill the date chip so the user can correct it before sharing. Today the date is only applied after upload (`suggestedDate`).
- **Notifications:**
  - Mute one post.
  - Notify on reactions.
  - Labels as a scope.
  - Memory notifications for circle and private posts (they need per-user generation).
- **Push:**
  - Rich notifications (action buttons).
  - Badge count on the PWA icon.
  - Verify background push (birthday, reminder) on an iPhone.
- **Visibility circles:**
  - Contacts visible only to a circle.
  - A default audience per user.
- **Per-user export** («my data»), filtered by what the user can see. Export is admin-only today because it contains everything.
- **Scheduled cloud backup** (Backblaze B2, encrypted). See [export.md](export.md).
- **Group dates:** a yearly repeat, if the owner asks for it.

## Technical

- **Older routers (`backend/src/routes/*.js`).** Move the remaining writes into `domain/` services, and lower `--max-warnings` in `backend/package.json` (114 now). When none are left, make `table-ownership` an error and remove `events/v1-bridge.ts`.
- **One visibility rule, not two.** `utils/visibility.js` and `utils/sensitive.js` (older routers, `req`) repeat the rules in `domain/contacts/access.ts` and `domain/posts/access.ts` (`ctx`). Move the remaining callers to the domain helpers and delete the utils.
- **Contact visibility outside the moved areas.** People, relationships, addresses and the map filter by `visibleContacts`. Check life events, reminders, gift participants, and group and label counts, which may still show or count another user's private contact.
- **Security hardening:**
  - Deny-by-default routing: auth unless a route is explicitly public.
  - A central resource loader per type.
  - Audit log actions for passkeys, export, security settings, portal guest actions and signage access.
  - An admin page to query `audit_log`.
  - A user's own account history.
- **Signage access log.** Who fetched a screen's feed (IP, country, device), an online dot from `last_accessed_at`, and an alert on a new IP.
- **Remove `users.linked_contact_id`.** Use `tenant_members.linked_contact_id` everywhere, then drop the column.
- **Performance at 5000+ posts:**
  - Virtual scrolling in long timelines.
  - Check the Knex pool settings.
  - Backfill `_medium.webp` for old `post_media` rows (they fall back to the full size).
  - Relationship suggestions take 38 ms for 450 contacts; cache them if they pass 1 s.
- **Bundle size.** zod makes the phone bundle bigger. Switch the contracts to `zod/mini` if it becomes a problem.
