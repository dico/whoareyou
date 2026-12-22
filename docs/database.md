# Database Schema

## Design Principles

- **Tenant isolation** — every data table has `tenant_id` (FK → tenants)
- **Soft deletes** — `deleted_at` timestamp (null = active)
- **Timestamps** — `created_at`, `updated_at` on most tables
- **UUIDs** — external-facing IDs are UUIDs; internal PKs are auto-increment integers
- **Visibility** — `shared` / `family` / `private` on contacts, posts, labels, gift orders; posts also support `circle` (see [security-access.md](security-access.md#visibility)). Query rules live in `utils/visibility.js`

## Core Tables

### tenants
Household/family unit. All data is scoped to a tenant.
- `id`, `uuid`, `name`, `portal_enabled`, `trusted_ip_ranges`

### users
Login accounts. Can be full members or household members without login.
- `email` — nullable (null for no-login members like children)
- `password_hash` — nullable
- `role` — `admin` or `member` (tenant-level)
- `is_system_admin` — global flag, can switch tenants
- `is_active` — false for deactivated or no-login members
- `linked_contact_id` — FK → contacts (links user to their own contact record)
- `totp_secret`, `totp_enabled`, `totp_backup_codes` — 2FA
- `reset_token_hash`, `reset_token_expires_at` — password reset
- `email_otp_hash`, `email_otp_expires_at`, `email_otp_sent_at`, `email_otp_attempts`, `email_otp_sends` — one-time email login code (migration 088, see [security-auth.md](security-auth.md#e-mail-login-code))

### contacts
People being tracked. Not login accounts.
- `first_name`, `last_name`, `nickname`
- `birth_day`, `birth_month`, `birth_year` — partial dates supported (e.g., day+month without year)
- `how_we_met`, `notes`
- `is_favorite`, `visibility`, `last_contacted_at`, `last_viewed_at`
- `is_sensitive` — orthogonal to visibility; when true the contact AND every post that references it (subject or tagged) is hidden from every session unless sensitive mode is on. See [security-access.md](security-access.md#sensitive-content-mode).

### posts
Universal timeline entries (replaces Monica's notes/activities/diary).
- `contact_id` — "about" contact (profile post)
- `company_id` — "about" group (group timeline post)
- `body` — post text
- `post_date` — when the event happened
- `visibility` — shared/family/circle/private
- `circle_id` — FK → visibility_circles (only for `visibility = 'circle'`; ON DELETE SET NULL as a fallback — the delete route converts posts to `private` first)
- `is_sensitive` — orthogonal to visibility; when true the post is hidden from every session unless that session has sensitive mode on. See [security-access.md](security-access.md#sensitive-content-mode).
- `author_contact_id` — FK → contacts. The primary source of author identity for display. Points directly to a contact, independent of user/guest/membership status. Set on creation, survives membership changes. `created_by` and `portal_guest_id` are kept for audit only.
- `portal_guest_id` — set when created by portal guest (audit field)

### post_media
Images, videos, documents attached to posts.
- `file_path`, `thumbnail_path` — web-accessible paths
- `file_type` — MIME type (`image/webp`, `video/mp4`, `application/pdf`, etc.)
- `original_name` — original filename for downloads
- `external_id` — e.g., `mg:12345` for MomentGarden imports (`:synced` suffix after sync)

### relationships
Bidirectional connections between contacts.
- `contact_id` → `related_contact_id` with `relationship_type_id`
- 21 system types: parent/child, spouse, sibling, grandparent, stepparent, godparent, partner, friend, colleague, owner/pet, etc.
- `start_date`, `end_date` — optional
- `created_by` — FK → users (migration 116): who added it. They may change or delete it with «Endre personer» at «Egne»; null (older rows) means only «Alle» may

### addresses
Shared address pool (contacts share addresses via `contact_addresses`).
- `street`, `city`, `postal_code`, `country`
- `latitude`, `longitude` — geocoded via Nominatim
- Move in/out history via `contact_addresses.moved_in_at`, `moved_out_at`

## Supporting Tables

| Table | Purpose |
|-------|---------|
| `contact_photos` | Multiple photos per contact, `is_primary` flag. `photo_tag_id` (migration 130): the tag it was cut from, when made with «Bruk som profilbilde» (FK `SET NULL`) |
| `photo_tags` | A box on a photo (migration 130): `post_media_id` or `contact_photo_id` (one of them, FK cascade), `contact_id` or `label` (a person or free text), `x`, `y`, `w`, `h` as fractions 0–1, `created_by`, `uuid`. See [features.md](features.md#photo-tags) |
| `contact_fields` | Flexible fields (phone, email, social media) via `contact_field_types` |
| `contact_field_types` | System + custom field type definitions |
| `labels` | Tags with `category` (group/interest) |
| `contact_labels` | Contact ↔ label junction |
| `contact_addresses` | Contact ↔ address with move history |
| `post_contacts` | Tagged contacts in posts |
| `post_comments` | Comments on posts (user or portal guest) |
Note: `post_media` includes `taken_at`, `latitude`, `longitude` for EXIF metadata from uploaded images.
| `post_reactions` | Emoji reactions (default ❤️) |
| `companies` | Companies, schools, clubs, teams (groups). Fields: type, description, parent_id (subgroups, any depth; FK `ON DELETE SET NULL`, the delete route moves children up to the grandparent) |
| `company_photos` | Group photos (same pattern as contact_photos) |
| `contact_companies` | Employment links with title and dates |
| `group_dates` | A group's own dates: title, date, optional time and note («Juleavslutning»). Removed with the group (FK cascade) |
| `life_events` | 10 event types with optional annual reminders |
| `life_event_contacts` | Linked contacts per life event |
| `reminders` | Custom reminders with recurrence |
| `notifications` | In-app notification queue |
| `sessions` | Active login sessions with device/IP tracking. Holds `show_sensitive_until` (timestamp, NULL = off) which controls per-device sensitive content visibility. |
| `passkeys` | WebAuthn credentials |
| `system_settings` | Key-value system config (SMTP, IP security, etc.) |
| `tenant_members` | User ↔ tenant membership (multi-tenant), `linked_contact_id` per tenant |
| `post_link_previews` | Cached og:image, og:title, og:description for URL previews |
| `dismissed_suggestions` | Dismissed relationship suggestions (per tenant) |
| `dismissed_duplicates` | Dismissed duplicate contact pairs (per tenant) |
| `dismissed_group_duplicates` | Groups with the same name set aside as «not the same group» (per tenant, migration 116) |
| `audit_log` | The security log ([security.md](security.md#audit-log)). `tenant_id` and `user_id` are FK `SET NULL` (migration 132): a row outlives the household or account it is about |
| `access_log` | What was read (migration 135, [security.md](security.md#access-log)): one row per call with a login, AI token or portal guest. `created_at`, `tenant_id`, `user_id`, `api_token_id`, `portal_guest_id`, `method`, `route` (the pattern), `params` (JSON), `status`, `row_count`, `ip_address`, `country`, `device`. No foreign keys; rows older than 12 months are deleted hourly |
| `export_log` | Export audit trail (user, IP, country, type, status, encryption) |
| `security_alerts` | When each security alert was last sent (migration 134, [security-auth.md](security-auth.md#security-alerts)): `kind`, `target` (unique together), `tenant_id` (FK cascade, NULL for the installation), `count`, `last_sent_at`. Throttles each to once an hour |
| `visibility_circles` | Admin-defined audience groups per tenant (e.g. "Foreldre"). `uuid`, `tenant_id`, `name` (unique per tenant). Migration 083. |
| `visibility_circle_members` | Circle ↔ user junction (`circle_id`, `user_id`, composite PK). Circles grant post visibility only. |
| `book_jobs` | Photo book definitions (title, contacts, date range, layout options). See [todo.md](todo.md) book generation section. |
| `user_notification_prefs` | Per-user, per-tenant, per-type notification rules. Columns: `user_id`, `tenant_id`, `type`, `scope` (interpretation depends on type: `none`/`all`/`favorites`/`family`/`guests`/`both`/`my_posts`/`all_posts`), `deliver_app`, `deliver_email`. Unique on (user_id, tenant_id, type). Missing rows fall back to "all + app on, email off" defaults in `utils/notification-prefs.js`. |
| `user_notification_overrides` | Per-contact override that wins over global rules. Columns: `user_id`, `tenant_id`, `contact_id`, `type`, `mode` (`always`/`never`). Unique on (user_id, tenant_id, contact_id, type). |
| `notifications.email_sent_at` | Timestamp column (migration 076). NULL = candidate for next email digest. Populated by `sendDigestFor()` after a successful email send. `MAX(email_sent_at) per user` implements the 60-minute digest throttle. |
| `push_subscriptions` | One row per subscribed browser/device for a user. Columns: `user_id`, `tenant_id`, `endpoint` (the push service URL; indexed on prefix 255), `p256dh`, `auth` (the VAPID-encrypted key material), `user_agent`, `last_used_at`. Rows are deleted on explicit unsubscribe or when the push service returns 404/410 (expired). |
| `user_notification_prefs.deliver_push` | Third delivery channel (migration 077), default `true`. Used alongside `deliver_app` and `deliver_email`. Push is sent immediately from `tryCreateNotification` — no throttling — because it's the "right now" channel. |
| `system_settings` keys `vapid_public_key`, `vapid_private_key` | Auto-generated on first push API call. Survives restarts. The private key MUST NOT leak — it is never exposed via any endpoint. |

## Gift Tables

| Table | Purpose |
|-------|---------|
| `gift_events` | Events (Christmas, birthday, etc.) with auto-fill. `directions` enum (`both`/`incoming`/`outgoing`) controls which gift tabs the event shows — defaults to `incoming` for wedding/birthday and `both` for christmas/other. Legacy `honoree_contact_id` is kept in sync with the first row from `gift_event_honorees` for backwards compatibility. |
| `gift_event_honorees` | Junction table mapping events to one or more honoree contacts. Used for weddings (bride+groom), joint birthdays, anniversaries. `position` controls display order. |
| `gift_products` | Reusable product catalog with URL scraping. `is_amount`: money or a gift card, each gift has its own amount ([gifts.md](gifts.md#concepts), migration 126). `created_by` is empty on a product a portal guest's wish made (migration 128) |
| `gift_product_links` | Store links per product, after the product's own link (`gift_products.url`), in `position` order (migration 125) |
| `gift_orders` | Gift registrations (from → to, status lifecycle) |
| `gift_order_participants` | Multi-sender/receiver per gift. Each row has either `contact_id` OR `company_id` set (never both), so a gift can come from/go to a person or a group (e.g. "Fra jobben"). |
| `gift_wishlists` | Wishlists per family member. `created_by` is empty on a list a portal guest's first wish made (migration 128) |
| `api_tokens` | API tokens for AI agents: `token_hash` (SHA-256), `token_prefix`, `scope` (read/write), `expires_at`, `revoked_at`, usage (`last_used_at`, `last_used_ip`, `request_count`) — migration 087. `allowed_ips` (migration 131): comma-separated addresses and IPv4 ranges the token works from, NULL for any ([security-auth.md](security-auth.md#api-tokens-ai-agents)) |
| `wishlist_shares` | Public wishlist share links (`token`, `token_hash`; `note`: who got it, members only, not on the public page) — migrations 086, 123 |
| `wishlist_share_contacts` | Which contacts a share link covers (one person or the whole family) |
| `gift_wishlist_items` | Items in wishlists |

## Signage Tables

| Table | Purpose |
|-------|---------|
| `signage_screens` | Token-based TV display configs. `token_hash` (SHA-256), `contact_uuids` (JSON), `display_mode` (slideshow/feed), `image_fit` (contain/cover), overlay toggles (`show_body/contact_name/date/reactions/comments`), `shuffle`, `include_sensitive`, `feed_layout`, `multi_image`, `slide_interval`, `days_back`, `allowed_ips` and `allowed_countries` (text, comma-separated, NULL: from anywhere). `last_accessed_at` updated on every feed fetch. |

## Portal Tables

| Table | Purpose |
|-------|---------|
| `portal_guests` | Guest accounts (separate from users). `can_post`, `see_wishlists`, `edit_own_wishes`, `see_tree`: what the guest may do ([portal.md](portal.md#rights-per-guest), migration 128) |
| `portal_guest_contacts` | Which contacts a guest can see |
| `portal_share_links` | Token-based shareable URLs |
| `portal_sessions` | Guest login sessions |

## Migration Conventions

- Files: `NNN_description.js` (sequential numbering)
- Each migration exports `up(knex)` and `down(knex)`
- Migrations run automatically on container start (`entrypoint.sh`)

### Creating a New Migration
```bash
cd backend
npx knex migrate:make description_name
# Then edit the generated file in src/migrations/
```
