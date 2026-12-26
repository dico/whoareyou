# Integrations

## MomentGarden Import

Import photos, videos, and captions from MomentGarden (Minnehagen) ZIP exports.

> The app has no page for the import yet; it is listed in [todo.md](todo.md#later-phase-8-pages-that-went-with-v1). The API (`/api/import`) is unchanged. The flow below is how v1's page used it.

### How It Works
1. User exports from MomentGarden (requires paid Star subscription)
2. ZIP files contain media files + `captions.txt`
3. `captions.txt` format: `YYYY-MM-DD HH:MM:SS : filename.JPEG : Caption text`
4. Each line becomes a post on the selected contact's timeline

### Import Flow (v1's page)
1. Select target contact (inline search with contact chips)
2. Upload ZIP file (one at a time, up to 1 GB, and at most 20,000 files, 500 MB per file and 4 GB in all when unpacked: `utils/zip-limits.js`)
3. Preview: client-side parsing of `captions.txt` via JSZip
4. Server processes: sharp for images, as-is for videos
5. Duplicate detection via `original_name` in `post_media`

### Sync Loves & Comments
After import, optionally sync from MomentGarden's API:
1. Paste `CakeCookie[Auth][User]` value from browser DevTools
2. "Fetch loves & comments" — scans all imported moments (batch-controlled)
3. User mapping: MG nicknames → WhoareYou contacts (auto-matched by name, manual override)
4. "Sync" — saves comments as `[Nickname] text`, reactions as ❤️
5. Synced moments marked with `:synced` suffix in `external_id`
6. Re-sync toggle for updating with new comments

### Access
- Every route under `/api/import` is for the household's admin (403 for others), checked before a ZIP is taken in.
- The import only sees and touches what the admin may see: the person it is for, the people the sync maps nicknames to and matches names against, and the posts (`sync-ids`, `discover-users`, and `sync-one`, which answers 404 for a post the admin cannot see before it fetches anything). An earlier failed import is repaired only on posts the admin can see.
- There is no cleanup before a new sync: an imported heart without a person is stored as the importer's own (`user_id`, no `contact_id`) and can't be told apart from members' ordinary hearts.

### Technical Details
- Backend: `routes/import.js` with `adm-zip` for extraction
- Moment ID extracted from filename prefix (e.g., `21483371_abc.JPEG` → `mg:21483371`)
- API calls to `momentgarden.com/api/loves/` and `/comments/slideshow/`
- 200ms delay between API calls to avoid rate limiting

## DB-IP (country of an IP)

The free «IP to Country Lite» database from [DB-IP](https://db-ip.com) (CC BY 4.0), fetched monthly and read on the server, so no address is sent out. Nothing to set up. How it is fetched, where it lives and who uses it: [security-network.md](security-network.md#country-lookups).

## SMTP (Email)

Configurable SMTP for email features.

### Setup
Innstillinger → Systemadministrasjon → E-post → host, port, user, password, from address.

### Used For
- **Login notifications**: email on new device/IP login
- **Invitations**: the link sent when an admin invites a member (or a welcome email with a password, through the API)
- **Password reset**: forgot-password flow
- **Test email**: verify SMTP config works

### Files
- `services/email.js` — `sendEmail()`, `sendLoginNotification()`, `verifySmtp()`
- `utils/settings.js` — `getSetting('smtp_*')` reads from `system_settings` table

## Brønnøysundregistrene (Brreg)

Norwegian Business Register lookup for auto-populating company data.

### How It Works
1. In the group's edit sheet, enter the org number and click «Slå opp»
2. Backend calls `data.brreg.no/enhetsregisteret/api/enheter/{orgNumber}`
3. Returns: company name, address, org form, industry codes
4. Fills in the fields (the name only when the group has none); the user saves

### Endpoint
- `GET /api/companies/brreg/:orgNumber` — proxy to Brreg API, returns formatted company data

### Files
- `routes/companies.js` — Brreg lookup endpoint with SSRF protection
- `web/src/lib/domain/GroupSheet.svelte` — the button and the fill-in

## MomentGarden — Manual Post Insert

For posts that weren't included in the ZIP export (text-only posts, corrupted images), use these SQL templates via `docker exec` in the app container.

### 1. Find contact and author IDs

```sql
-- Find the contact (whose wall the post goes on)
SELECT id, uuid, first_name, last_name FROM contacts
WHERE tenant_id = 1 AND first_name = 'Emma';

-- Find the author contact (who posted it)
SELECT id, uuid, first_name, last_name FROM contacts
WHERE tenant_id = 1 AND first_name = 'Grandma';
```

### 2. Insert a post

```sql
INSERT INTO posts (uuid, tenant_id, body, post_date, contact_id, author_contact_id, visibility, created_at, updated_at)
VALUES (
  UUID(),                          -- auto-generated UUID
  1,                               -- tenant_id
  'Post text here',                -- body
  '2020-03-08',                    -- post_date (YYYY-MM-DD)
  870,                             -- contact_id (whose wall — from step 1)
  425,                             -- author_contact_id (who posted — from step 1)
  'shared',                        -- visibility
  NOW(), NOW()
);
```

To include in MG author management and sync, add an external_id marker:
```sql
-- Get the post ID just inserted
SET @post_id = LAST_INSERT_ID();

-- Add a dummy media entry so MG-authors page shows it (optional)
-- Only needed if you want the post to appear in MG sync flow
INSERT INTO post_media (post_id, tenant_id, file_path, file_type, external_id, sort_order, file_size)
VALUES (@post_id, 1, '', 'text/plain', 'mg:MOMENT_ID', 0, 0);
```

### 3. Add likes (reactions)

```sql
-- Find post_id first
SELECT id FROM posts WHERE tenant_id = 1 AND body LIKE '%text fragment%' LIMIT 1;

-- Add a like from a specific contact
INSERT INTO post_reactions (post_id, tenant_id, emoji, contact_id, created_at)
VALUES (
  POST_ID,                         -- post_id from above
  1,                               -- tenant_id
  '❤️',                            -- emoji
  CONTACT_ID,                      -- contact_id of the person who liked
  '2020-03-08 10:18:20'            -- created_at (from MG loves API)
);
```

### 4. Add comments

```sql
INSERT INTO post_comments (post_id, tenant_id, body, contact_id, created_at, updated_at)
VALUES (
  POST_ID,                         -- post_id
  1,                               -- tenant_id
  'Comment text here',             -- body
  CONTACT_ID,                      -- contact_id of commenter
  '2020-03-08 19:43:33',           -- created_at
  '2020-03-08 19:43:33'            -- updated_at
);
```

### Notes
- `author_contact_id` is the display author — use this instead of `created_by`
- `contact_id` on posts is the "about" contact (whose wall), not the author
- All IDs are internal integer IDs, not UUIDs (use the SELECT queries to find them)
- `tenant_id` must match across all tables
- **Likes and comments are synced automatically** — when `external_id` is set to `mg:MOMENT_ID` (without `:synced`), the "Sync loves & comments" function on the MG admin page will fetch them from MomentGarden. No need to insert reactions/comments manually unless MomentGarden is no longer accessible.

## Monica CRM Import

One-time migration script for users coming from Monica.

### What Migrates
- Contacts (422), labels (14), contact fields (114), addresses (107)
- Relationships (433), posts from notes (76) and activities (36)
- Reminders (41)

### What Doesn't Migrate
- Profile photos (manual re-upload needed)
- Pets, journal entries, documents, gifts, conversations, debts

### How to Run
```bash
# From inside the container:
node src/migrate-monica.js

# Or from the server:
docker exec -w /app/backend whoareyou-app node src/migrate-monica.js
```

Configure `TARGET_TENANT_ID` and `TARGET_USER_ID` at the top of the script.
