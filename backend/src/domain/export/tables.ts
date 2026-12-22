// What a backup holds (docs/export.md): every table of the household, row by row with all its
// columns, under tables/<name>.json in the ZIP. Only secrets are taken out. A table is either
// in BACKUP_TABLES or in LEFT_OUT with the reason, and test/api/export.test.ts fails when a
// table in the database is in neither, so a new migration cannot fall out of the backup
// without anyone noticing.

/** How the rows of one household are found in a table. */
export type Scope =
  /** tenant_id is the household */
  | { by: 'tenant' }
  /** the household's own rows and the built-in ones (tenant_id NULL), which its rows point at */
  | { by: 'tenant-or-built-in' }
  /** the household's own row in tenants */
  | { by: 'household' }
  /** the accounts that are members of the household */
  | { by: 'members' }
  /** rows whose `column` points at one of the household's rows in `parent` (a tenant table) */
  | { by: 'parent'; column: string; parent: string };

export type BackupTable = {
  scope: Scope;
  /** Columns left out of the backup, each with why. Only secrets. */
  omit?: Readonly<Record<string, string>>;
};

const tenant: Scope = { by: 'tenant' };
const parent = (column: string, table: string): Scope => ({ by: 'parent', column, parent: table });

const PASSWORD = 'password hash: a restored account sets a new password';
const LINK_TOKEN = 'the secret in a shared link: links are made again after a restore';

/**
 * The tables in the backup, in an order where a row's references come before it, so a
 * restore can insert them top to bottom.
 */
export const BACKUP_TABLES: Readonly<Record<string, BackupTable>> = {
  // The household and who is in it
  tenants: { scope: { by: 'household' } },
  users: {
    scope: { by: 'members' },
    omit: {
      password_hash: PASSWORD,
      totp_secret: 'two-factor secret: set up again after a restore',
      totp_backup_codes: 'two-factor backup codes',
      reset_token_hash: 'password reset link',
      email_otp_hash: 'one-time login code'
    }
  },
  tenant_members: { scope: tenant },
  household_permissions: { scope: tenant },

  // Built-in types the household's rows point at, and its own
  contact_field_types: { scope: { by: 'tenant-or-built-in' } },
  relationship_types: { scope: { by: 'tenant-or-built-in' } },
  life_event_types: { scope: { by: 'tenant-or-built-in' } },

  // People, deleted ones (the trash) included
  contacts: { scope: tenant },
  contact_fields: { scope: tenant },
  contact_photos: { scope: tenant },
  contact_views: { scope: tenant },
  dismissed_duplicates: { scope: tenant },
  dismissed_suggestions: { scope: tenant },
  relationships: { scope: tenant },
  addresses: { scope: tenant },
  contact_addresses: { scope: tenant },

  // Groups
  companies: { scope: tenant },
  company_photos: { scope: tenant },
  contact_companies: { scope: tenant },
  group_dates: { scope: tenant },
  dismissed_group_duplicates: { scope: tenant },

  // Labels and circles
  labels: { scope: tenant },
  contact_labels: { scope: parent('label_id', 'labels') },
  visibility_circles: { scope: tenant },
  visibility_circle_members: { scope: parent('circle_id', 'visibility_circles') },

  // Posts, deleted ones included
  posts: { scope: tenant },
  post_contacts: { scope: parent('post_id', 'posts') },
  post_groups: { scope: tenant },
  post_media: { scope: tenant },
  post_comments: { scope: tenant },
  post_reactions: { scope: tenant },
  post_link_previews: { scope: parent('post_id', 'posts') },
  memory_hidden: { scope: tenant },
  // Tags on post photos and profile pictures (contact_photos.photo_tag_id points back here)
  photo_tags: { scope: tenant },

  // Life events, reminders and tasks
  life_events: { scope: tenant },
  life_event_contacts: { scope: parent('life_event_id', 'life_events') },
  reminders: { scope: tenant },
  tasks: { scope: tenant },

  // Gifts
  gift_events: { scope: tenant },
  gift_event_honorees: { scope: parent('event_id', 'gift_events') },
  gift_event_recipients: { scope: tenant },
  gift_event_recipient_members: { scope: parent('recipient_id', 'gift_event_recipients') },
  gift_products: { scope: tenant },
  gift_product_links: { scope: parent('product_id', 'gift_products') },
  gift_orders: { scope: tenant },
  gift_order_participants: { scope: parent('order_id', 'gift_orders') },
  gift_wishlists: { scope: tenant },
  gift_wishlist_items: { scope: parent('wishlist_id', 'gift_wishlists') },
  gift_notes: { scope: tenant },
  wishlist_shares: { scope: tenant, omit: { token: LINK_TOKEN, token_hash: LINK_TOKEN } },
  wishlist_share_contacts: { scope: parent('share_id', 'wishlist_shares') },

  // Each member's notification choices
  user_notification_prefs: { scope: tenant },
  user_notification_overrides: { scope: tenant },

  // The family portal's guests and links
  portal_guests: { scope: tenant, omit: { password_hash: PASSWORD } },
  portal_guest_contacts: { scope: parent('portal_guest_id', 'portal_guests') },
  portal_share_links: { scope: tenant, omit: { token_hash: LINK_TOKEN } },

  // Photo books, info screens and the export log
  book_jobs: { scope: tenant },
  signage_screens: { scope: tenant, omit: { token: LINK_TOKEN, token_hash: LINK_TOKEN } },
  export_log: { scope: tenant }
};

/** Tables that are not in the backup, and why. */
export const LEFT_OUT: Readonly<Record<string, string>> = {
  sessions: 'logins on devices: everyone logs in again after a restore',
  retired_refresh_tokens: 'hashes of refresh tokens the sessions swapped out (reuse detection)',
  portal_sessions: 'portal guests’ logins on devices',
  passkeys: 'passkeys belong to a device and are made again',
  api_tokens: 'AI keys are secrets and are made again',
  push_subscriptions: 'push keys belong to a browser and are made again when it subscribes',
  notifications: 'the notification list tells about changes; what it points at is in the backup',
  security_alerts: 'when each security alert was last sent, to send it at most hourly',
  system_settings: 'the server’s settings, shared by every household and holding its secrets',
  invitations: 'invitation links hold token hashes; invitations are sent again after a restore',
  idempotency_keys: 'answers to writes the app sent again after a network failure, kept a day',
  knex_migrations: 'the schema’s history; the manifest names the last migration',
  knex_migrations_lock: 'a lock used while migrating',
  audit_log:
    'the security log (sign-ins, IP addresses, devices of every member) is for the server, not a copy in a file',
  access_log:
    'what every member read, with IP addresses and devices: the server’s record of an incident, not a copy in a file'
};
