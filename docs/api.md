# API Reference

Base URL: `/api`

All endpoints require authentication unless noted. Responses are JSON. The contracts for most answers and requests are zod schemas in [shared/contracts/src](../shared/contracts/src).

**Authentication:** send `Authorization: Bearer <access token>`. The access token is a JWT that lasts 15 minutes; get a new one from `POST /api/auth/refresh`. An API token (`way_…`, [ai-agent.md](ai-agent.md)) goes in the same header. Files under `/uploads` are opened with the media cookie `way_media` (or the header), never `?token=` ([security-auth.md](security-auth.md#session-cookie)).

## Auth (`/api/auth`)

The refresh token is never in a body. Every way in sets it as the httpOnly cookie `way_refresh` (`Path=/api/auth`, `SameSite=Strict`) and answers `{ token, must_change_password, user }`. `/refresh` and `/logout` read the cookie and need the header `X-Requested-With` (any value). Details: [security-auth.md](security-auth.md#session-cookie).

| Method | Endpoint                    | Auth         | Description                                                                                                                                   |
| ------ | --------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/register`                 | No           | Create tenant + admin user (only when open registration is on, or for the first user)                                                         |
| POST   | `/login`                    | No           | Email + password. Answers the session, or the next step (`requires_2fa`, `requires_email_code`, `requires_2fa_setup`) with a `challengeToken` |
| POST   | `/forgot-password`          | No           | Request password reset email                                                                                                                  |
| POST   | `/reset-password`           | No           | Set new password with token                                                                                                                   |
| POST   | `/2fa/verify`               | No           | Complete 2FA challenge                                                                                                                        |
| POST   | `/2fa/email/verify`         | No           | Complete login with the one-time email code (`challengeToken`, `code`)                                                                        |
| POST   | `/2fa/email/resend`         | No           | Send a new email code for the same login (max 3, 30 s apart)                                                                                  |
| POST   | `/passkey/login-options`    | No           | Start passkey auth                                                                                                                            |
| POST   | `/passkey/login`            | No           | Verify passkey + create session                                                                                                               |
| POST   | `/invitation`               | No           | What an invitation link is for (token in the body)                                                                                            |
| POST   | `/invitation/accept`        | No           | Choose a password and sign in                                                                                                                 |
| POST   | `/refresh`                  | Cookie       | A new access token `{ token }`. Swaps the refresh token in the cookie. 401 and a cleared cookie when the session is gone                      |
| POST   | `/logout`                   | Cookie       | End the session and clear the cookie                                                                                                          |
| GET    | `/me`                       | Yes          | Current user, avatar, role and permissions in the active household                                                                            |
| PUT    | `/profile`                  | Yes          | Update name/email                                                                                                                             |
| POST   | `/change-password`          | Yes          | Change password (revokes other sessions)                                                                                                      |
| PATCH  | `/language`                 | Yes          | Set preferred language                                                                                                                        |
| POST   | `/sensitive-mode`           | Yes          | Show sensitive content on this session: `{ enabled, durationMinutes? }`                                                                       |
| GET    | `/2fa/status`               | Yes          | 2FA enabled?                                                                                                                                  |
| POST   | `/2fa/setup`                | Yes          | Get QR code + secret                                                                                                                          |
| POST   | `/2fa/enable`               | Yes          | Verify code + enable                                                                                                                          |
| POST   | `/2fa/disable`              | Yes          | Disable (requires password)                                                                                                                   |
| GET    | `/passkeys`                 | Yes          | List registered passkeys (`id`, `credential_id`, `device_name`, `last_used_at`, `created_at`)                                                 |
| POST   | `/passkey/register-options` | Yes          | Start passkey registration                                                                                                                    |
| POST   | `/passkey/register`         | Yes          | Store passkey                                                                                                                                 |
| DELETE | `/passkeys/:id`             | Yes          | Remove passkey                                                                                                                                |
| GET    | `/sessions`                 | Yes          | Active sessions (with country)                                                                                                                |
| DELETE | `/sessions/:uuid`           | Yes          | Revoke session                                                                                                                                |
| DELETE | `/sessions`                 | Yes          | Revoke all other sessions                                                                                                                     |
| GET    | `/login-history`            | Yes          | Own sign-ins and failed attempts, last 90 days, at most 30 (`LoginHistory`)                                                                   |
| GET    | `/my-tenants`               | Yes          | List user's tenant memberships                                                                                                                |
| POST   | `/switch-tenant`            | Yes          | Switch active tenant (stored on the session)                                                                                                  |
| GET    | `/household`                | Yes          | The household's members: name, avatar, linked contact                                                                                         |
| GET    | `/members`                  | Admin        | List tenant members                                                                                                                           |
| POST   | `/invite`                   | Admin        | Add member: without login, by link (`by_link: true`), or with a password                                                                      |
| PUT    | `/members/:uuid`            | Admin        | Update member                                                                                                                                 |
| POST   | `/members/:uuid/invitation` | Admin        | A new invitation link (the old one stops working)                                                                                             |
| DELETE | `/members/:uuid/invitation` | Admin        | Withdraw the invitation                                                                                                                       |
| GET    | `/permissions`              | Admin        | What members and limited members may do                                                                                                       |
| PUT    | `/permissions`              | Admin        | Change one cell of the matrix                                                                                                                 |
| DELETE | `/permissions`              | Admin        | Back to the defaults                                                                                                                          |
| PUT    | `/tenant`                   | Admin        | Rename tenant                                                                                                                                 |
| GET    | `/tenant/security`          | Admin        | Get trusted IP ranges                                                                                                                         |
| PUT    | `/tenant/security`          | Admin        | Set trusted IP ranges                                                                                                                         |
| GET    | `/tenant/access-log/actors` | Admin        | The household's accounts, AI tokens and portal guests, for «Hva ble lest» (`AccessLogActors`)                                                 |
| GET    | `/tenant/access-log`        | Admin        | `?kind=user\|token\|guest&id=<uuid>&from=&to=` (ISO times): what they read in this household (`AccessLogExport`, [security.md](security.md#access-log)) |
| GET    | `/tenant-sessions`          | Admin        | Active sessions of the household's members                                                                                                    |
| DELETE | `/tenant-sessions`          | Admin        | «Logg ut alle»: every session in the household and its portal guests', except your own → `SessionsEnded`                                      |
| DELETE | `/tenant-sessions/:uuid`    | Admin        | Revoke a member's session                                                                                                                     |
| GET    | `/tenants`                  | System admin | Every household                                                                                                                               |

## Contacts (`/api/contacts`)

| Method | Endpoint                      | Description                                                                                                                                                                                                                                                                                                                                                       |
| ------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/directory`                  | Everyone the caller can see (not themselves), in one list, for the app's people list                                                                                                                                                                                                                                                                              |
| GET    | `/:uuid/profile`              | The app's person page: the person, fields, addresses, groups, relationships, household, recent posts                                                                                                                                                                                                                                                              |
| POST   | `/by-links`                   | «Hent fra profil»: `{ urls: [...] }` (1–100 LinkedIn/Facebook profile links) → `{ links: [{ url, people }] }`, one per link in order: the people the caller can see whose linkedin/facebook (or website) field is the same profile, however it is written (`profileLinkKey` in [profile-links.ts](../shared/contracts/src/profile-links.ts)). A read sent as POST |
| GET    | `/`                           | List contacts (search, filter, sort, paginate). Filters: `label` (name), `company` (uuid) + optional `company_active=true` (current members only) and `company_subgroups=true` (include members of subgroups — used by group tagging), `favorite`, `birth_year`                                                                                                   |
| GET    | `/:uuid`                      | Contact detail with photos, fields, labels, relationships, addresses                                                                                                                                                                                                                                                                                              |
| POST   | `/`                           | Create contact                                                                                                                                                                                                                                                                                                                                                    |
| PUT    | `/:uuid`                      | Update contact                                                                                                                                                                                                                                                                                                                                                    |
| DELETE | `/:uuid`                      | Soft delete                                                                                                                                                                                                                                                                                                                                                       |
| GET    | `/search/global`              | Search contacts + posts + companies                                                                                                                                                                                                                                                                                                                               |
| GET    | `/mention-suggestions`        | People for @-mentions                                                                                                                                                                                                                                                                                                                                             |
| GET    | `/birth-years/list`           | Birth years in use                                                                                                                                                                                                                                                                                                                                                |
| GET    | `/upcoming-birthdays/list`    | Next 30 days (works without birth year)                                                                                                                                                                                                                                                                                                                           |
| GET    | `/field-types/list`           | Available field types                                                                                                                                                                                                                                                                                                                                             |
| POST   | `/:uuid/fields`               | Add contact field                                                                                                                                                                                                                                                                                                                                                 |
| PUT    | `/:uuid/fields/:id`           | Update field                                                                                                                                                                                                                                                                                                                                                      |
| DELETE | `/:uuid/fields/:id`           | Delete field                                                                                                                                                                                                                                                                                                                                                      |
| GET    | `/tools/trash`                | List soft-deleted contacts                                                                                                                                                                                                                                                                                                                                        |
| POST   | `/tools/restore/:uuid`        | Restore soft-deleted contact                                                                                                                                                                                                                                                                                                                                      |
| DELETE | `/tools/permanent/:uuid`      | Permanently delete contact and files                                                                                                                                                                                                                                                                                                                              |
| DELETE | `/tools/empty-trash`          | Permanently delete all trashed contacts                                                                                                                                                                                                                                                                                                                           |
| GET    | `/tools/duplicates`           | Find potential duplicate contacts (filters dismissed)                                                                                                                                                                                                                                                                                                             |
| GET    | `/tools/merge-preview`        | What a merge would do, row by row (run in a transaction that is rolled back)                                                                                                                                                                                                                                                                                      |
| POST   | `/tools/merge`                | Merge two contacts                                                                                                                                                                                                                                                                                                                                                |
| POST   | `/tools/dismiss-duplicate`    | Dismiss a duplicate pair                                                                                                                                                                                                                                                                                                                                          |
| POST   | `/tools/restore-duplicate`    | Restore a dismissed duplicate                                                                                                                                                                                                                                                                                                                                     |
| GET    | `/tools/dismissed-duplicates` | List dismissed duplicate pairs                                                                                                                                                                                                                                                                                                                                    |

## Posts (`/api/posts`)

Reading posts. Every list applies visibility and sensitive mode (`visiblePosts` in `domain/posts/access.ts`). Contracts in [posts.ts](../shared/contracts/src/posts.ts).

| Method       | Endpoint                           | Description                                                                                                                                               |
| ------------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET          | `/timeline`                        | The timeline, newest first. `scope` (Hjem's choices), `contact` (a person's tab), `group` (a group's tab, with its subgroups), `cursor`, `limit` (max 50) |
| GET          | `/memories/day`                    | Posts from this day in earlier years. `date` (YYYY-MM-DD, default today), `days` (1 or 7)                                                                 |
| GET          | `/map`                             | The map's photo layer: photos with GPS coordinates                                                                                                        |
| GET          | `/:uuid/view`                      | One post, as in the timeline                                                                                                                              |
| GET          | `/:uuid/groups/:groupUuid/members` | Who was in a tagged group when the post was made                                                                                                          |
| POST, DELETE | `/:uuid/hide-memory`               | Hide a post from Minner, or show it again                                                                                                                 |
| GET          | `/gallery`                         | Photo gallery for a contact (posts about them, tagging them, or with them tagged in a photo) or `company` (`subgroups=1` includes subgroups)                                                                               |
| GET          | `/:uuid/comments`                  | List comments                                                                                                                                             |
| GET          | `/link-preview`                    | Read a link's title, description and picture (safe fetch, [security-network.md](security-network.md#fetching-remote-pages-and-pictures-ssrf))             |

Writing posts:

| Method | Endpoint              | Description                                                                                                                                                                                             |
| ------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/`                   | Create post. `visibility` ∈ shared/family/circle/private; `circle_uuid` required for `circle` (must be a circle the user belongs to). Optional `post_date` (backdated post, validated; defaults to now). Needs text, a `link_preview`, or `has_media: true` when photos follow (`/:uuid/media`); else 400 |
| PUT    | `/:uuid`              | Update post (supports `about_contact_uuid` and `company_uuid` for moving between walls — mutually exclusive, setting one clears the other)                                                              |
| DELETE | `/:uuid`              | Delete post (to the bin)                                                                                                                                                                                |
| POST   | `/:uuid/comments`     | Add comment                                                                                                                                                                                             |
| DELETE | `/:uuid/comments/:id` | Delete own comment                                                                                                                                                                                      |
| POST   | `/:uuid/reactions`    | Toggle reaction (❤️)                                                                                                                                                                                    |
| PUT    | `/:uuid/author`       | Admin: reassign post author. Accepts `{ contact_uuid }` (any contact), `{ user_id }`, or `{ guest_id }`. Sets `author_contact_id` directly — works for contacts without user/guest accounts.            |
| GET    | `/mg-imported`        | Admin: MomentGarden-imported posts the admin may see (visibility, sensitive mode), for reassigning authors                                                                                              |
| PUT    | `/mg-bulk-author`     | Admin: reassign the author on many MomentGarden-imported posts                                                                                                                                          |

The bin and clean-up:

| Method | Endpoint            | Description                                                 |
| ------ | ------------------- | ----------------------------------------------------------- |
| GET    | `/trash`            | List soft-deleted posts the caller may see                  |
| POST   | `/restore/:uuid`    | Restore soft-deleted post                                   |
| DELETE | `/permanent/:uuid`  | Permanently delete post and files                           |
| DELETE | `/trash`            | Permanently delete every post in the bin the caller may see |
| GET    | `/duplicates`       | The same moment stored more than once («Like innlegg»)      |
| POST   | `/duplicates/merge` | Merge such copies into one post                             |

`GET /api/calendar/upcoming` gives «Snart»: birthdays, anniversaries, gift events and group dates ahead (`scope`: `close` or `all`). A person the user set to `never` for `birthday` or `anniversary` notifications is left out of those, under both scopes.

## Uploads (`/api`)

| Method | Endpoint                             | Description                                                                       |
| ------ | ------------------------------------ | --------------------------------------------------------------------------------- |
| POST   | `/contacts/:uuid/photos`             | Upload contact photo (image only, sharp processed)                                |
| PUT    | `/contacts/:uuid/photos/:id/primary` | Set primary photo                                                                 |
| DELETE | `/contacts/:uuid/photos/:id`         | Delete photo                                                                      |
| POST   | `/posts/:uuid/media`                 | Upload post media (images, videos, documents). Returns `suggestedDate` from EXIF. |
| DELETE | `/posts/:uuid/media/:mediaId`        | Delete individual media item and files                                            |
| POST   | `/posts/:uuid/media/:mediaId/rotate` | Turn a picture 90°                                                                |

## Relationships (`/api/relationships`)

| Method | Endpoint                 | Description                                                  |
| ------ | ------------------------ | ------------------------------------------------------------ |
| GET    | `/graph`                 | The family graph for the tree (everyone the caller can see)  |
| GET    | `/types`                 | List relationship types                                      |
| POST   | `/`                      | Create relationship                                          |
| PUT    | `/:id`                   | Update relationship                                          |
| DELETE | `/:id`                   | Delete relationship                                          |
| GET    | `/suggestions`           | Auto-suggested missing relationships (9 rules)               |
| POST   | `/suggestions/dismiss`   | Dismiss a suggestion                                         |
| POST   | `/suggestions/restore`   | Restore dismissed suggestion                                 |
| GET    | `/suggestions/dismissed` | List dismissed suggestions                                   |
| GET    | `/consistency`           | Relationship consistency report (age, direction, duplicates) |

## Other Modules

### Addresses (`/api/addresses`)

CRUD, geocoding, map data, merge duplicates, move in/out history. An address is shared; a person's stay there (`contact_addresses`, its `link_id`) has their own kind (`label`), `is_primary` and moving dates. The person page's profile lists their stays (`addresses`, current first with the primary first, then earlier ones; dates as days).

- `POST /` — a new address where the person lives: `{ contact_uuid, street, postal_code?, city?, country?, label?, moved_in_at?, is_primary? (default true) }`; 201 `{ address: { id, … } }` (`AddressCreated`).
- `POST /link` — the person lives (or lived, with `moved_out_at`) at an address that is there: `{ contact_uuid, address_id, label?, moved_in_at?, moved_out_at?, is_primary? }`. 409 if they live there already.
- A stay that becomes primary makes the person's other stays secondary (one main home).
- `PUT /:addressId` — the address's fields, for everyone who lives there.
- `PATCH /residents/:linkId` — one stay: `{ moved_in_at?, moved_out_at?, label?, is_primary?: true }`. Ending is `moved_out_at`; `is_primary` on an ended stay is a 400.
- `PATCH /contact/:uuid/:addressId/move-out` (`{ moved_out_at? }`, today when left out), `/move-in`, and `DELETE /contact/:uuid/:addressId` (removes the person's link, for a mistake).

### Labels (`/api/labels`)

CRUD, batch assign/remove contacts, category (group/interest).

### Companies / Groups (`/api/companies`)

CRUD with type (company/school/club/team/association/class/other), description, parent groups. Employee/member management with titles and dates. Brreg lookup (`GET /brreg/:orgNumber`). Photo CRUD (`GET/POST /:uuid/photos`, `PUT/DELETE /photos/:id`). Label import (`POST /import-from-label`). The app's page is `/groups`.

**Subgroups** (`companies.parent_id`, any depth — e.g. Åsly skole › 9. trinn › 9A). Tree helpers in [utils/group-tree.js](../backend/src/utils/group-tree.js) load the tenant's tree once and walk it in memory.

- `GET /` — `top_level=1` returns only groups without a parent (the list page uses it when browsing; search/type filter cover all levels). Each row adds `subgroup_count`, `total_member_count` (distinct current members incl. all subgroups) and `path` (ancestor names, root first).
- `GET /:uuid` — `currentEmployees`/`previousEmployees` cover the group **and all subgroups**; each row has `group_uuid`/`group_name` so the page can toggle "all" ↔ "direct only" without a new request. `company.ancestors` (breadcrumb, root → parent), `company.parent`, `company.children` (with `member_count` incl. their subgroups, `subgroup_count`).
- `POST /` / `PUT /:uuid` — `parent_uuid` sets the parent (`null` = top level). PUT rejects loops (under itself or one of its subgroups) with 400; unknown parent → 404.
- `DELETE /:uuid` — subgroups move up to the deleted group's parent (not deleted).
- `GET /directory` — every group at once, for the app's group list and map. `GET /:uuid/page` — the app's group page. `GET /:uuid/member-history` — who is or was in it.
- `GET /tools/duplicates`, `/tools/dismissed-duplicates`, `/tools/merge-preview`; `POST /tools/dismiss-duplicate`, `/tools/restore-duplicate`, `/tools/merge` — groups with the same name (Opprydding → Like grupper).
- `POST /:uuid/dates` — a date of the group's own: `{ title, date (YYYY-MM-DD), time? (HH:MM), note? }`; returns 201 `{ id }`. `PUT /dates/:id` changes what is sent and `DELETE /dates/:id` removes it (204). Each sends `group.changed`. The group page (`GET /:uuid/page`) lists them in `dates`, with the dates of the groups above it (`group` names the one it belongs to; null for its own). «Snart» (`GET /api/calendar/upcoming`) has them as `group_date` items for groups you or your family are in, or follow.
- `POST /:uuid/employees` — `{ contact_uuid, title?, start_date?, end_date? }`; returns `link_id`. 409 if the person already has a current link (no `end_date`) or a past link with the same `start_date`. `PUT /employees/:linkId` updates `title`/`start_date`/`end_date`.

### Contact overview (`/api/reports`)

`POST /api/reports/contacts` — body `{ filters: [...], columns: [...] }`, returns `{ total, truncated, rows }` (max 2000 rows). Powers `/contacts/overview`. The client sends typed pieces, never SQL; unknown types → 400. Contract in [shared/contracts/src/reports.ts](../shared/contracts/src/reports.ts), implemented in [domain/contacts/report.ts](../backend/src/domain/contacts/report.ts). Each field value has its `id`, so the app's table can change it.

- **Filters** (all AND-ed): `name`, `last_name` (`match: 'exact'` optional), `group` (`uuid`, `subgroups` default true, `former`), `label` (`id`), `birth_year` (`from`/`to`), `birth_month`, `city` (current address), `favorite`, `deceased`, `relation` (`role` = relationship type name or inverse_name, e.g. `parent`), `field` (`field` = contact field type name, or builtin `birthday`/`birth_year`/`address`/`photo`/`group`/`label`). `mode: 'missing'`/`'not'` negates.
- **Columns**: `birthday`, `address` (primary current), `groups`, `labels`, `field` (`field`), `relation` (`role`, `fields: [...]` — fields of the related people, e.g. parents' phone).
- Every contact in the response — including people pulled in via `relation` — passes `filterVisibleContacts` + `filterSensitiveContacts`. Relationships with `end_date` set are ignored.

### Life Events (`/api/life-events`)

CRUD, 10 types, annual reminder opt-in, linked contacts.

### Reminders (`/api/reminders`)

CRUD, recurring (yearly).

### Notifications (`/api/notifications`)

The feed, read marks, each user's rules and overrides, and push devices. API tokens never get here. How notifications are made, filtered and delivered: [features.md](features.md#notifications).

| Method | Endpoint     | Description                                                                                     |
| ------ | ------------ | ----------------------------------------------------------------------------------------------- |
| GET    | `/feed`      | The newest notifications (`limit`, default 50, max 100), for the bell and the notification page |
| POST   | `/mark-read` | `{ ids? }`: these, or all unread                                                                |

Notification payloads beyond `title` put structured data in `body` as pipe-separated strings so the app can render a richer item:

| Type             | `body` format                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `birthday`       | `{contact_uuid}`                                                                                                                                                                                                                                                                                                                                                                                     |
| `anniversary`    | `{contact_uuid}\|{event_type}\|{years}` — rendered as a per-type sentence ("Det er 12 år siden X gikk bort"): in-app via `notifications.anniversaryByType.*` in the locales, e-mail/push via [services/notification-text.js](../backend/src/services/notification-text.js) (keep in sync). Custom types fall back to `notifications.anniversary`. Not generated in the event's own year (years < 1). |
| `reminder`       | `{contact_uuid?}`                                                                                                                                                                                                                                                                                                                                                                                    |
| `memory`         | `{count}\|{thumbnail_path}\|{post_uuid}` — `title` = years ago                                                                                                                                                                                                                                                                                                                                       |
| `family_post`    | `{post_uuid}\|{thumbnail_path?}`                                                                                                                                                                                                                                                                                                                                                                     |
| `family_comment` | `{post_uuid}\|{preview}`                                                                                                                                                                                                                                                                                                                                                                             |

**Per-user preferences and per-contact overrides** (`utils/notification-prefs.js`):

| Method | Endpoint         | Description                                                                                               |
| ------ | ---------------- | --------------------------------------------------------------------------------------------------------- |
| GET    | `/prefs`         | List of per-type rules + valid scopes (`meta`) for UI rendering                                           |
| PUT    | `/prefs/:type`   | Upsert `{ scope, deliver_app, deliver_email }` for a type. Validates scope per type.                      |
| GET    | `/overrides`     | Per-contact overrides for current user (joined with contact name + avatar)                                |
| POST   | `/overrides`     | Create/update override `{ contact_uuid, type, mode }` where `mode ∈ {'always','never'}`; answers `{ id }` |
| DELETE | `/overrides/:id` | Remove an override                                                                                        |

| Method | Endpoint            | Description                                                         |
| ------ | ------------------- | ------------------------------------------------------------------- |
| GET    | `/push/vapid-key`   | Returns the public VAPID key for the browser to subscribe           |
| POST   | `/push/subscribe`   | Register a `PushSubscription` payload — upserts on (user, endpoint) |
| POST   | `/push/unsubscribe` | Remove a subscription by endpoint                                   |
| POST   | `/push/test`        | Send a test push to the current user's active subscriptions         |

### Visibility circles (`/api/circles`)

Named subsets of tenant members used as a post audience (`visibility = 'circle'`). Grant visibility only. See [security-access.md](security-access.md#visibility-circles).

| Method | Endpoint | Auth  | Description                                                                                                            |
| ------ | -------- | ----- | ---------------------------------------------------------------------------------------------------------------------- |
| GET    | `/mine`  | Yes   | Circles the current user belongs to (`uuid`, `name`) — feeds the post visibility picker                                |
| GET    | `/`      | Admin | All circles with members (`uuid`, names) and `post_count`                                                              |
| POST   | `/`      | Admin | Create `{ name, user_uuids }`                                                                                          |
| PUT    | `/:uuid` | Admin | Rename and/or replace members `{ name?, user_uuids? }`. Removed members' post notifications for the circle are pruned. |
| DELETE | `/:uuid` | Admin | Delete; the circle's posts become `private` (creator-only)                                                             |

Audit actions: `circle.create`, `circle.update`, `circle.delete`.

### API tokens (`/api/api-tokens`)

Short-lived tokens for AI agents and scripts — see [ai-agent.md](ai-agent.md). Admin only, and only from a normal login session (a token can't manage tokens).

| Method | Endpoint          | Description                                                                                                         |
| ------ | ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| GET    | `/`               | The user's tokens in this tenant (`status`: active/expired/revoked, `last_used_at`, `request_count`)                |
| POST   | `/`               | Create `{ name, scope: 'read'\|'write', hours: 1\|4\|24\|168 }` → includes plaintext `token` (only time it's shown) |
| POST   | `/:uuid/revoke`   | Revoke immediately                                                                                                  |
| GET    | `/:uuid/activity` | The token's audit rows (method, path, status, denied reason)                                                        |

Audit actions: `api_token.create`, `api_token.revoke`, `api_token.read`, `api_token.write`, `api_token.denied`.

### Gifts (`/api/gifts`)

Products (CRUD, URL scraping, images), events (CRUD, auto-fill), orders (CRUD, status lifecycle), wishlists (CRUD, items).

Gift history is ordered by when the gift belongs, not when it was registered: `COALESCE(event date, created_at)` newest first. Imported history is registered years after the event, so `created_at` alone would put old Christmases on top.

- `GET /api/gifts/orders?contact_uuid=&status=&type=&event_uuid=&limit=` — each order includes `event_uuid`, `event_name`, `event_date`. `limit` defaults to 50, max 1000 (a contact's full history).
- `GET /api/gifts/products?search=&url=&amount=1&limit=` — `amount=1`: only the amounts (money, gift cards), for «300» typed as a gift, the most given first.
- `GET /api/gifts/products/:uuid` → `{ product, links, orders, wishlist_items }` — `orders` (the product's gift history) include `notes`, `event_uuid`, `event_name`, `event_date`.
- `PUT /api/gifts/orders/:uuid` `{ product_uuid, title, … }` — relinks that one gift to another product (used by «Bytt produkt»); other gifts with the old product are untouched.

The gift plan (the app's Gaver page):

- `GET /api/gifts/planning?event=<uuid>` — an occasion with its recipients, gifts and ideas (the next occasion when left out)
- `GET /api/gifts/history/:contactUuid` — what a person got and gave, and from whom
- `POST /api/gifts/events/:uuid/recipients` (one or more), `PUT` and `DELETE /api/gifts/recipients/:uuid` — the recipients on an occasion. Removing one deletes only the gifts and ideas the caller can see
- `POST /api/gifts/events/:uuid/received` — gifts received («Fått»); `PUT /api/gifts/events/:uuid/givers` turns a giver typed as a name into people or groups on all their gifts
- `POST /api/gifts/products/:uuid/merge` — merge another product into this one
- `PUT /api/gifts/products/:uuid/shops` `{ order: ['own' | linkId, …] }` — every shop in a new order; the first becomes the product's own link and price (400 unless each shop is named once)
- `GET /api/gifts/shopping` → `{ gifts }` — the shopping list: the family's gifts at «Skal kjøpes», each with `shop`, `event_name` and `hidden_from`

Wishlist share links — one token covering one or more contacts (one person, or the whole family):

- `GET /api/gifts/wishlist-shares` → `{ shares: [{ uuid, token, created_at, contacts: [{ uuid, first_name, last_name }] }] }`
- `POST /api/gifts/wishlist-shares` `{ contact_uuids }` → `{ uuid, token }`
- `PUT /api/gifts/wishlist-shares/:uuid` `{ contact_uuids }` — change who the link covers; URL stays the same
- `DELETE /api/gifts/wishlist-shares/:uuid` — revoke; the link stops working

### Public wishlists (`/api/public/wishlists`) — no auth

- `GET /:token` — `{ people: [{ first_name, last_name, avatar, items: [{ id, title, description, url, price, image }] }] }`. Each person's default wishlist; only open (unfulfilled) items.
- `GET /:token/image?item=ID` or `?avatar=INDEX` — serves the uploaded image of an open item on one of the shared lists, or the avatar of person INDEX in `people`. External image URLs are returned as-is in `image`.
- Rate limit: 120 req/min per IP.

### Books (`/api/books`)

Photo books (no pages in the app yet). Endpoints and `layout_options`: [books.md](books.md).

### Signage (`/api/signage`)

Token-based, read-only display of timeline posts on TVs / digital signage.

**Admin (an admin of the household, signed in; others get 403):**

| Method | Endpoint                  | Description                                                                    |
| ------ | ------------------------- | ------------------------------------------------------------------------------ |
| GET    | `/`                       | List screens for this tenant, with `client_ip` (a hint) and `geo_ready`        |
| POST   | `/`                       | Create screen (returns URL with token)                                         |
| PATCH  | `/:uuid`                  | Update screen configuration (only what is sent)                                |
| DELETE | `/:uuid`                  | Delete screen                                                                  |
| POST   | `/:uuid/regenerate-token` | Issue a new token (invalidates old URL)                                        |

Every write goes through `domain/signage/service.ts` and sends `signage.changed` (the app refreshes `['signage']`). The app manages screens at `/settings/signage` and shows them at `/signage/:token`.

**Public (token-based, no auth):**

| Method | Endpoint                 | Description                                                                                                                                 |
| ------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/feed/:token`           | Fetch posts for display, respects all screen config (contacts, visibility, days_back, sensitive, display_mode). Rate limited 60 req/min/IP. |
| GET    | `/media/:token?path=...` | Serve an image file. Path traversal hardened (reject `..`, absolute paths, null bytes; `path.join` + trailing-sep `startsWith` guard).      |

Both answer 404, as for an unknown token, to a request the screen's `allowed_ips` / `allowed_countries` refuse ([security-public.md](security-public.md#signage-info-screen)).

Screen configuration options: `display_mode` (slideshow/feed), `slide_interval`, `visibility_filter`, `days_back`, `shuffle`, `show_body/contact_name/date/reactions/comments`, `max_posts`, `feed_layout` (horizontal/vertical), `multi_image` (collage/first), `image_fit` (contain/cover), `include_sensitive`, `allowed_ips` and `allowed_countries` (comma-separated; empty or null: anywhere; a list it can't read is a 400 with `fields`).

### Export (`/api/export`)

Data export with two modes: instant JSON ZIP (`GET /data`) and full backup with media (`POST /full`, `GET /status/:jobId`, `GET /download/:jobId`). **Admin only** — exports contain every member's private and circle posts. See [export.md](export.md) for field documentation.

### System Admin (`/api/system`)

System settings, SMTP config, tenant management, IP security, the log (`GET /audit`), and what was read in any household (`GET /access-log/actors`, `GET /access-log?kind=&id=&from=&to=`, as the household's `/api/auth/tenant/access-log`; [security.md](security.md#access-log)). `DELETE /sessions`: «Logg ut alle» in the installation (every session and portal guest session, except your own) → `SessionsEnded`.

### Import (`/api/import`)

MomentGarden ZIP import, loves/comments sync with user mapping. **Admin only**, every route, and only for posts and people the admin may see. The app has no page for it yet (phase 8). See [integrations.md](integrations.md).

### Portal (`/api/portal`)

Guest auth (login, share link), who they are and their rights (`GET /me`), people, timelines (`GET /timeline` for everyone the guest may see, `GET /contacts/:uuid/timeline` for one person; both `?limit=&offset=`, newest first, the same visibility rules), photos, guest posts, comments, reactions, e-mail choices, wishlists (`GET /wishlists`; the guest's own wishes: `POST /wishes`, `PUT` and `DELETE /wishes/:id`) and the family tree (`GET /tree`). What a right leaves off answers 403 ([portal.md](portal.md#rights-per-guest)). Contracts in [portal.ts](../shared/contracts/src/portal.ts); the pages are in [portal.md](portal.md#pages). Off in code until phase 8 (`PORTAL_ENABLED`): every route answers 404.

### Portal Admin (`/api/portal-admin`)

Household admins only (403 for others). Contracts in [portal-admin.ts](../shared/contracts/src/portal-admin.ts); what the page does is in [portal.md](portal.md#admin).

- `GET /settings` — the household's switch (`enabled`) and whether the portal is on in code and for the system (`available`). The switch is saved with `PUT /api/auth/tenant/security` `{ portal_enabled }`.
- `GET /guests`, `POST /guests`, `PUT /guests/:uuid` (only what is sent, `rights` too; `is_active: false` signs out every device), `DELETE /guests/:uuid`, `PUT /guests/:uuid/contacts`.
- `GET /links` (not revoked), `POST /links` → `{ uuid, url }` with the token after `#` (`<origin>/portal/s#<token>`), shown only in this answer; `DELETE /links/:uuid`.
- `GET /sessions` (live, with country), `DELETE /sessions/:uuid`.

### Live updates (`/api/events`)

Server-Sent Events for the app. Each message is a `RealtimeMessage` ([realtime.ts](../shared/contracts/src/realtime.ts)) that names the query keys that changed; it carries no data. The first message is `{ type: "hello", keys: [] }`, and a comment line every 25 s keeps proxies from closing the stream. The server closes the stream when the access token expires; the app renews the token and connects again.

### Remote pictures (`/api/media`)

`GET /api/media/remote-image?url=` fetches a picture from another site through the safe fetch and answers with the bytes (a photo dragged in from another site onto a profile picture or a logo). The app then crops and uploads it like a file.

### Photo tags (`/api/photo-tags`)

Who or what is where in a photo ([features.md](features.md#photo-tags), contracts in [photos.ts](../shared/contracts/src/photos.ts)). A photo is `media` (a `post_media` id) or `profile` (a `contact_photos` id); a box is `{ x, y, w, h }` in fractions of the photo.

| Method | Endpoint                         | Description                                                                                                                                                  |
| ------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/photo-tags?media=` / `?profile=` | The tags on a photo the caller sees, left to right, each with `can_remove` and `can_use_as_profile`. 404 for a photo they don't see                       |
| POST   | `/photo-tags`                    | `{ media \| profile, contact_uuid \| label, box }` → 201 `{ tag }`. 404 for a person they don't see, 409 when the person is tagged in the photo already |
| DELETE | `/photo-tags/:uuid`              | By the tag's maker, whoever may change the photo, or the tagged person (403 otherwise) → 204                                                               |
| POST   | `/photo-tags/:uuid/profile-photo` | The tagged person's profile picture becomes a square cut around the tag («Endre personer» on them) → 201 `{ photo }`                                       |
| GET    | `/contacts/:uuid/tagged-photos`  | The photos the person is tagged in, newest first: on posts and on other people's profile pictures the caller sees                                          |
