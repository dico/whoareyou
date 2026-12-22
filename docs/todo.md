# TODO

Open work only. When something is done, delete it here and describe the result in the area's doc. Older design notes (photo book, portal notifications) are in git: `git show f59ab70:docs/todo.md`.

## From the owner (open)

- **Gifts: a list to take to the shops (sketch first).** Planning works on a PC, but there is no compact view of all recipients and what to buy when out shopping.
- **Forms: errors for fields the form doesn't show.** When the server answers with `fields` for a field the form has no input for (e.g. `contact_uuid`), nothing is shown. About 12 forms. Fix it once, in `Field`/`FormError` handling, not per form.
- **Cleanup → Relasjoner suggests a wrong «Snu» on some «Middels» rows.** Check the rule against the real data. The 20 «Høy» rows are right.
- **Relationships: Agnes Andresen is stored as Robert's grandchild,** but is probably his grandmother. Check her, and whether others in the same branch are reversed (owner verifies in the browser).
- **Browser extension: fill in contacts from LinkedIn and Facebook.** Built, and the owner is testing it. Next: more fields per site, and the profile picture from Facebook in full size. Found (22 Dec): it takes `og:image`, else the largest round header picture (`extension/extract-profile.js`); both are small. The size is in Facebook's signed address (`stp=…`), so it cannot be changed in the URL. Likely way: the header picture links to its photo page (`/photo/?fbid=…`); the extension's background fetches that page with the user's login and takes its `og:image` (full size). Needs a live Facebook page to build and test.
- **Later:** a plain shopping list (groceries). Not discussed yet, and not the same as the gift list.

## Later (phase 8: pages that went with v1)

The data and API are still there. Only the app pages are missing.

- **Family portal.** The pages and the admin page exist ([portal.md](portal.md)); on in dev, off in prod (`PORTAL_ENABLED`) until the owner has tried it.
  - Next: push (`portal_push_subscriptions`), and the «add to home screen» banner v1 had.
  - **Wishlists and the portal belong together.** «Del ønskelister med lenke» (a plain link, no login) must stay, for those who only want the list. The portal's Ønskelister draw the lists as the link's page does (`PublicWishlist`, [portal.md](portal.md#rights-per-guest)). Left: one setting for whose lists someone may see, so a guest's lists and the links don't drift apart.
  - **Guests' posts on the info screen:** they show with the guest's name (features.md, Signage). Left to decide: whether a screen should be able to leave guests' posts out.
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
- **Security checklist** (open items from [security-checklist.md](security-checklist.md), by id):
  - S-05: deny-by-default routing (auth unless a route is explicitly public), with a test that sweeps every route. A central resource loader per type.
  - S-06: one test that signs in to household A and asks for rows from household B on every area.
  - S-02, S-03: TOTP always for admins; a failure limit per account on passwords, not just per IP.
  - S-04: «Log out everyone» for a household admin and for the installation.
  - S-07: tokens can be locked to IP addresses.
  - S-08, S-12: alert the household's admins (in the app and by e-mail) on a new AI token or admin, a login from a new country, a large export, and many failed logins. Also to Pulse.
  - S-09, S-11: audit actions for passkeys, export, security settings, portal guest actions and signage access; an admin page to query `audit_log`; a user's own login history.
  - S-10: an access log for sessions: one row per call (who, route pattern, ids, status, row count, IP, country), kept 12 months, exported per account and period as CSV.
  - S-13: scan prod's open ports; decide whether system admin needs IP/VPN or a fresh 2FA.
  - S-14: country lookups in a local database (DB-IP Lite) instead of ipgeolocation.io.
  - S-15: HSTS on the pages too (nginx), not only on `/api`.
  - S-16: a written procedure for changing each secret (JWT key, database password, SMTP, VAPID, ipgeolocation key), tried once.
  - S-17: try a restore from the Pulse backup and write the date in [security-model.md](security-model.md#incidents).
  - S-18: turn on Dependabot (`.github/dependabot.yml` for the npm workspaces).
- **Signage access log.** Who fetched a screen's feed (IP, country, device), an online dot from `last_accessed_at`, and an alert on a new IP.
- **Remove `users.linked_contact_id`.** Use `tenant_members.linked_contact_id` everywhere, then drop the column.
- **Performance at 5000+ posts:**
  - Virtual scrolling in long timelines.
  - Check the Knex pool settings.
  - Backfill `_medium.webp` for old `post_media` rows (they fall back to the full size).
  - Relationship suggestions take 38 ms for 450 contacts; cache them if they pass 1 s.
- **Bundle size.** zod makes the phone bundle bigger. Switch the contracts to `zod/mini` if it becomes a problem.
