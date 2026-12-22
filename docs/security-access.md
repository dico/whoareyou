# Security: who sees and may do what

Part of [security.md](security.md). The rules live in one place each (see [conventions.md](conventions.md#one-place-per-thing)):
- `domain/<area>/access.ts` for the services (`visibleContacts`, `visiblePosts`, `visibleOrders`).
- `utils/visibility.js` and `utils/sensitive.js` for the older routers. They apply the same rules with `req`.

Change a rule in both until the older routers are gone.

## Tenant isolation

- Every data table has `tenant_id`, and every query filters on it. `tenantScope` sets it from the JWT, and services read `ctx.tenantId`.
- **Households are watertight.** An admin role, or `is_system_admin`, in one household gives nothing in another. See [security-auth.md](security-auth.md#several-households).
- **Ids in a request are checked too,** not just used: a person, group, type or filter named in a body or query must belong to the household (a life event's type is built-in or the household's own). `test/api/cross-household.test.ts` checks every route ([testing.md](testing.md#route-lists-and-households)).

## Visibility

| Level | Who sees | Applies to |
|-------|----------|------------|
| `shared` | The household, plus portal guests and signage | posts, contacts, labels, gift orders |
| `family` | The household's members, plus signage set to «shared + family» | same |
| `circle` | Members of `posts.circle_id` and the creator | posts only |
| `private` | Only the creator | all |

- **Services:**
  - `visibleContacts(ctx)` in `domain/contacts/access.ts`.
  - `visiblePosts(ctx)` and `mayEditPost` / `mayChangeAudience` in `domain/posts/access.ts`.
- **Older routers** (`utils/visibility.js`):
  - `filterVisibleContacts(req)` and `filterVisiblePosts(req)`.
  - `loadVisiblePost(req, uuid)` gives 404 when not visible.
  - `resolvePostVisibility` (you can only post into a circle you are in).
  - `postAudienceUserIds` (who gets post and comment notifications).
- **Portal guests** see only `shared` posts. Signage and photo books use explicit allow-lists (`shared`, or `shared` + `family`), so circle and private posts never appear there.
- **Files.** `/uploads/posts/…` follows the same rule ([security-network.md](security-network.md#uploads)).

### Visibility circles

Admin-defined subsets of members (`visibility_circles` + `_members`, Innstillinger → Kretser). Typical use: a «Foreldre» circle for notes about the children, who have their own logins.

- **Visibility only.** A circle gives no admin or edit rights.
- **Membership is read at query time.** Removing someone hides the circle's posts from them at once, and deletes their notifications about those posts.
- **Narrowing a post's audience** also deletes notifications (which contain previews) for those who can no longer see it.
- **Deleting a circle** turns its posts `private` (creator only), never broader. A `circle` post with `circle_id` NULL is creator only.

## Sensitive content mode

A second axis, separate from visibility. A post or contact can be marked sensitive (health notes, say), and the user turns sensitive content on and off per device. The case it covers: showing family photos to a guest without exposing a father's medical history.

- **Columns:**
  - `posts.is_sensitive`.
  - `contacts.is_sensitive`, which also hides every post where the contact is the subject (`posts.contact_id`) or tagged (`post_contacts`).
- **Per session, not per user:** `sessions.show_sensitive_until` (NULL or past = off). New sessions start with it off, and it never spreads to other devices.
- **Turning it on:** `POST /api/auth/sensitive-mode { enabled, durationMinutes }`, from the profile page, for 4 hours (default), until midnight, a week, or until turned off.
- **Enforced in the backend.** `authenticate` sets `req.showSensitive` (and `ctx`).
  - Sensitive items are missing from the response itself: posts through `visiblePosts`, contacts through `utils/sensitive.js` / `visibleContacts`.
  - This covers search, birthdays, the family graph, `birth-years`, `mg-imported` and photo books.
  - `GET /contacts/:uuid` answers 404.
  - A photo tag of a sensitive person is left out (`visibleTags` in `domain/photos/access.ts`); the tag alone does not hide the post ([features.md](features.md#photo-tags)).
- **UI cue.** When the mode is on, sensitive items are marked with an eye with a line through it.
- **Never in the family portal.** A guest never sees a sensitive post, nor a post about or tagging a sensitive person, whatever else is in it (`guestSafePosts` in `routes/portal.js`, used by the feeds and the photos), nor a sensitive person's wishlist or place in the family tree (`guestPeople`, `guestAccess` in `domain/portal/access.ts`), nor their picture, not even the small one beside a comment (`middleware/uploads-access.js`). Sensitive content is for the household, in sensitive mode (the owner, 22 Dec 2026).
- **Threat model:** physical proximity for a short time (a guest holding the phone, a projector). It is not a boundary against a compromised browser or network.
- **Not covered:**
  - Field-level sensitivity.
  - Sensitive life events, reminders and contact fields.
  - Asking for the password again before turning it on (deliberately left out).

## Roles and permissions

- **Roles:** `admin` (Administrator), `member` (Medlem) and `limited` (Begrenset, e.g. children). Admins may always do everything.
- **Permissions:** a fixed list of actions (`shared/contracts/src/permissions.ts`), each `all`, `own` or `none` for members and limited members:
  - `contacts.create`, `contacts.edit`, `contacts.delete`
  - `posts.delete`, `gifts.delete`, `groups.delete`
  - `labels.manage`, `circles.manage`
  - `cleanup`
- **Admin only, and not in the list:** members, invitations, roles, trusted networks, sessions, AI access, import, the family portal, info screens, and export.
  - Export holds every member's private and circle posts. `PUT /api/auth/permissions` refuses it (400).
  - `audit_log` is not in the backup (`LEFT_OUT`).
- **«own»** means the row's `created_by`. A row without it is nobody's own. Adding people, export and cleanup are all or nothing.
- **What the actions cover:**
  - `contacts.edit` covers addresses and relationships. An address change must be allowed for everyone linked to it.
  - `gifts.delete` covers wishes and product links.
  - `labels.manage` covers putting people on labels and taking them off, also through `PUT /api/contacts/:uuid` and «Konverter til gruppe».
  - With `circles.manage` = `own`, the circle list shows only one's own circles.
- **Relationships are looser.** Anyone with `contacts.edit` at `all` or `own` may add a relationship between two people they can see.
  - Changing or deleting one is for its creator (`relationships.created_by`) or `all`.
  - Older relationships have no creator, so only `all` can change them.
  - The app gets `mine` per relationship and greys out the rest.
- **Changing a post** (`mayEditPost`, `mayChangeAudience`):
  - The writer may do everything.
  - Others need `posts.delete` at `all` (admins always have it) to change text, people, groups, place, date or link card, to move the post, or to add, remove or rotate photos.
  - Only the writer or an admin changes the audience. Sending the same audience again is no change.
  - The app gets `can_edit` and `can_change_visibility` per post.
  - Comments and reactions are open to everyone who sees the post.
- **Defaults** (no rows in `household_permissions`):
  - Members may do everything with people, posts, gifts, groups and labels, but not circles, export or cleanup.
  - Limited members add and change people, and delete only their own people, posts and gifts.
- **Enforced in the backend** by `can()` / `requirePermission()` in `domain/auth/permissions.ts`, from the services and from guards on the older routers.
  - A refusal is 403 `forbidden`.
  - API tokens act with their user's role.
- **The matrix:** Innstillinger → Husstand og medlemmer → Roller og tilgang (`/api/auth/permissions`). Changes are logged as `household.permission` and `household.permission_reset`.
- **Cleanup tools** (bin, duplicates, merging people, addresses and groups, `/api/companies/tools/*`) need `cleanup`. API tokens are blocked from them.
- **Duplicate posts** are copies only with the same visibility and circle, and for private posts the same writer (`twinOf`). Merging copies with different audiences is refused (409).

## The bin

Innstillinger → Papirkurv, for those with `cleanup`.

- **What it shows:** only what the caller could see before deletion. That means people shared with the household or made by the caller, and sensitive items only in sensitive mode.
- **Deleting for good** asks first (danger confirm). It removes the person, their photos and fields, and their links in other areas, through those areas' services, in one transaction, and then the files. Posts and addresses stay.

## Gifts are secret from their recipients

A household member must not see what they are getting until the occasion is over, so a spouse or the children can have their own login. The server enforces this on every read path.

- **Who is a recipient.** The user's linked contact (`getLinkedContactId`) is a recipient when it:
  - is on the gift as a recipient,
  - is in a group that is a recipient (current membership),
  - is a member of the plan's recipient row (`gift_event_recipient_members`), or
  - is an honoree of the occasion.
- **Received gifts** (`order_type` 'incoming') are never secret.
- **Until when:** the day after the occasion's date, by the server's `TZ` (Europe/Oslo). Without a dated occasion, until the status is `given`. Being given early doesn't reveal a gift on a dated occasion.
- **Who still sees it:**
  - The gift's creator and its givers.
  - Everyone else in the household (private gifts only for their creator).
  - Admins are not exempt when they are the recipient.
- **One helper:** `hideOwnSurprises` in `domain/gifts/access.ts`, applied by `visibleOrders`, which every member read of `gift_orders` uses. Next to it:
  - `visibleProducts`: a product used only by a surprise for you is hidden, unless you made it, a gift you see uses it, or it is on a wishlist.
  - `secretWishIds` and `secretRecipientRows`.
  - `surpriseSecrets` for the export.
- **For the recipient the gift doesn't exist.** It is left out of:
  - Counts, totals and budgets, and the plan's rows that include them.
  - «Snart» on Hjem, the person page's gift card and history.
  - Product lists, search and product history.
- **Wishlists.**
  - **Shown as open:** a wish chosen for a hidden gift (`fulfilled_by_order_id`), or marked as got by someone else (`fulfilled_by` ≠ them). The owner can't undo that mark (the change is ignored silently).
  - **Their own marks show:** marking it as got themselves gives nothing away.
  - **On their own list,** `GET /api/gifts/wishlists/:uuid?bought=1` («Vis det som er kjøpt») shows other people's hand marks as «Kjøpt av noen andre». Wishes chosen for a still-secret gift stay open.
- **Writes.** A hidden gift, product or recipient row answers 404 to every change (`findVisibleOrder`).
- **Export and backup**, for the one who makes them, leave out:
  - Their surprises, the products only those use, and the plan rows about them.
  - The marks on their own wishes, and their own gift note (`withoutSurprises` in `domain/export/backup.ts`).
  - The manifest doesn't count what was left out.
- **Gift notes** (`giftNotes` in `domain/gifts/notes.ts`):
  - Only for people the caller can see, never the caller's own, nor a group the caller is in now.
  - `PUT /api/gifts/notes` answers 404 for those.
- **Realtime.** `gift.order.changed` makes `['gifts']` and `['contacts']` stale without naming people.
- **Notifications** carry no gift content. A new one must use `visibleOrders` for its receiver.
- **Merging people or groups.** The preview and report count only visible gifts, and say nothing about surprise rows or gift notes (`hiddenFromMergeReport`). The merge itself moves everything.
- **Removing a recipient** deletes only the gifts the caller can see. The rest lose the row (`recipient_id` SET NULL), and the caller isn't told.
- **Accepted:**
  - The public wishlist link (`/w/`) hides fulfilled wishes from everyone, so a recipient opening their own link can see which wishes are gone.
  - The «wish oracle»: hiding taken wishes from their owner would make the list lie.
