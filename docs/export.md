# Data Export

> **Important:** A new table must be added to `BACKUP_TABLES` or `LEFT_OUT` (with the reason) in `backend/src/domain/export/tables.ts`; `backend/test/api/export.test.ts` fails until it is. New columns are in the backup by themselves (`tables/`); a secret column must be listed under `omit`, and the test fails on columns that look secret (`*_hash`, `*secret*`, `token`, `password`, `*backup_codes*`).

## Overview

Two export modes, for admins, under Innstillinger → Eksporter data (`/settings/export`):

1. **Data only (JSON)** — instant ZIP download with all metadata as JSON files
2. **Full backup** — background job producing ZIP with JSON + all media files

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/export/encryption` | Get encryption status (admin only) |
| PUT | `/api/export/encryption` | Set/clear the household's encryption password (admin only) |
| GET | `/api/export/data` | Instant JSON-only ZIP download |
| POST | `/api/export/full` | Start full export job (returns jobId) |
| GET | `/api/export/status/:jobId` | Poll job progress (includes encrypted flag) |
| GET | `/api/export/download/:jobId` | Download completed full export |
| GET | `/api/export/log` | Export history (admin only) |

## Security

- All endpoints require authentication + tenant scope
- Every route is **admin only** — the export is a full household backup including other members' `private` and `circle` posts, private contacts and gifts; the log has IP addresses
- Export rate limited: 10 requests per hour per user
- Jobs are tied to userId + tenantId — other users get 404
- Temp files use random UUIDs (not guessable)
- Files deleted after download (download-once)
- Rate limited: one active job per user

## Encryption

- Optional AES-256-GCM encryption with PBKDF2 key derivation (310,000 iterations)
- Password set in Innstillinger → Eksporter data (admin only), per household: `system_settings` key `export_encryption_password:<tenant id>`. The old key for the whole server (`export_encryption_password`) still applies to a household that has not set its own; before, an admin of any household could change it for all
- Encrypted files use `.zip.enc` extension
- Format: salt (16 bytes) + IV (12 bytes) + auth tag (16 bytes) + encrypted data
- Admin can skip encryption per download for local use

## Export Log

All export activity is logged in `export_log` table:
- Logged at request start (status: started), updated through lifecycle
- Status values: started → ready → downloaded (or failed)
- Records: user, IP address, country (`countryCodeOf`, [security-network.md](security-network.md#country-lookups)), type, encryption status, file size
- Visible to admins (audit trail)
- Temp files older than 1 hour are removed by the job `exports.cleanup`, every 30 minutes

## ZIP Structure

```
whoareyou-export-YYYY-MM-DD.zip
├── manifest.json
├── contacts.json
├── relationships.json
├── posts.json
├── companies.json
├── labels.json
├── addresses.json
├── life-events.json
├── reminders.json
├── gifts.json
├── tables/                   (the complete backup: one file per table)
│   ├── contacts.json
│   ├── posts.json
│   └── …                     (every table in BACKUP_TABLES)
└── media/                    (full export only)
    ├── contacts/{uuid}/      (profile photos)
    ├── posts/{uuid}/         (post media)
    └── companies/{uuid}/     (group photos + logos)
```

## JSON File Fields

### manifest.json
- `version` — export format version (`2.0` since `tables/` was added)
- `exportDate` — ISO timestamp
- `format` — "data-only" or "full"
- `stats` — counts per entity type (the readable files)
- `migration` — the last migration that had run, so a restore knows which schema the rows fit
- `tables` — rows per table in `tables/`
- `leftOut` — the tables that are not in the backup, with the reason
- `omittedColumns` — the secret columns taken out, per table, with the reason

### tables/*.json (the complete backup)
Every table of the household, row by row with all its columns, as the database has them (internal ids included, so the rows can be put back with their references). The list and how each table's rows are found are in `backend/src/domain/export/tables.ts`, in an order where a row's references come first:
- Rows with `tenant_id` = the household; built-in types (`contact_field_types`, `relationship_types`, `life_event_types`) with `tenant_id` NULL as well; the household's row in `tenants`; the accounts that are members (`users`, via `tenant_members`); join tables through their parent (`contact_labels`, `post_contacts`, `gift_event_honorees` …)
- Deleted contacts and posts (the trash) are included
- `DATE` columns are `YYYY-MM-DD`; `DATETIME`/`TIMESTAMP` are ISO strings in UTC; `TIME` is `HH:MM:SS`
- Taken out: password hashes, two-factor secrets and backup codes, reset and login codes, and the tokens of shared links (wishlists, portal, info screens), which are made again after a restore
- The full export's `media/` holds the files these rows point at (people's and groups' photos, group logos, post media), the trash included; thumbnails and medium sizes are made again from the originals

The JSON files above `tables/` are the older readable format, unchanged.

### contacts.json
Each contact includes:
- `uuid`, `first_name`, `last_name`, `nickname`
- `birth_day`, `birth_month`, `birth_year`, `deceased_date`
- `how_we_met`, `notes`, `is_favorite`, `visibility`
- `last_contacted_at`, `created_at`, `updated_at`
- `photos[]` — file_path, thumbnail_path, is_primary, caption, taken_at, sort_order
- `fields[]` — type (email/phone/etc), value, label

### relationships.json
- `contact_uuid`, `related_contact_uuid`
- `type`, `inverse_name`
- `start_date`, `end_date`, `notes`

### posts.json
Each post includes:
- `uuid`, `body`, `post_date`, `visibility`, `created_at`
- `circle` — circle name when `visibility = 'circle'` (nullable)
- `contact_uuid` — profile post target (nullable)
- `company_uuid` — group post target (nullable)
- `media[]` — file_path, thumbnail_path, file_type, original_name
- `comments[]` — body, contact_uuid, created_at
- `reactions[]` — emoji, contact_uuid
- `tagged_contacts[]` — array of contact UUIDs
- `link_preview` — url, title, description, image_url, site_name

### companies.json
Each company/group includes:
- `uuid`, `name`, `type`, `description`
- `industry`, `website`, `phone`, `email`, `notes`
- `org_number`, `logo_path`, `address`, `latitude`, `longitude`
- `parent_uuid` — parent group (nullable)
- `created_at`
- `photos[]` — file_path, thumbnail_path, is_primary, caption, taken_at
- `members[]` — contact_uuid, title, start_date, end_date

### labels.json
- `name`, `color`, `category`
- `contacts[]` — array of contact UUIDs

### addresses.json
- `id`, `street`, `city`, `postal_code`, `country`
- `latitude`, `longitude`, `created_at`
- `residents[]` — contact_uuid, label, is_primary, moved_in_at, moved_out_at

### life-events.json
- `type`, `event_date`, `description`, `remind_annually`
- `contact_uuid` — primary contact
- `linked_contacts[]` — array of contact UUIDs

### reminders.json
- `contact_uuid`, `title`, `reminder_date`
- `is_recurring`, `is_completed`, `created_at`

### gifts.json
Nested structure:
- `events[]` — uuid, name, event_type, event_date, honoree_contact_uuid, notes
- `products[]` — uuid, name, description, url, image_url, default_price, currency_code, is_amount, links[]
- `orders[]` — uuid, event_uuid, product_uuid, title, status, order_type, price, currency_code, notes, visibility, participants[]
- `wishlists[]` — uuid, contact_uuid, name, is_default, visibility, items[]

## Tables NOT Exported

`LEFT_OUT` in `backend/src/domain/export/tables.ts`, also in the manifest:
- `sessions`, `portal_sessions` — logins on devices: everyone logs in again after a restore
- `passkeys` — belong to a device and are made again
- `api_tokens` — AI keys are secrets and are made again
- `push_subscriptions` — push keys belong to a browser
- `notifications` — the list tells about changes; what it points at is in the backup
- `system_settings` — the server's settings, shared by every household and holding its secrets
- `knex_migrations`, `knex_migrations_lock` — the schema's history; the manifest names the last migration
