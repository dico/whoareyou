// Which part of the backend owns each table: the only place allowed to write
// to it (docs/conventions.md, "One place per thing"). Everything else reads
// freely but writes through the owner's service.
//
// Enforced by the ESLint rule table-ownership (eslint/table-ownership.js),
// as warnings while v1's routes still write directly. A new table needs a
// line here, or the rule reports it.

export const OWNERS = {
  // contacts
  contacts: 'domain/contacts',
  contact_fields: 'domain/contacts',
  contact_field_types: 'domain/contacts',
  contact_photos: 'domain/contacts',
  contact_views: 'domain/contacts',
  dismissed_duplicates: 'domain/contacts',

  // relationships
  relationships: 'domain/relationships',
  relationship_types: 'domain/relationships',
  dismissed_suggestions: 'domain/relationships',

  // addresses
  addresses: 'domain/addresses',
  contact_addresses: 'domain/addresses',

  // groups (the tables are still called companies)
  companies: 'domain/groups',
  company_photos: 'domain/groups',
  contact_companies: 'domain/groups',
  group_dates: 'domain/groups',
  dismissed_group_duplicates: 'domain/groups',

  // labels
  labels: 'domain/labels',
  contact_labels: 'domain/labels',

  // posts, with media, comments and reactions
  posts: 'domain/posts',
  post_contacts: 'domain/posts',
  post_groups: 'domain/posts',
  post_media: 'domain/posts',
  post_comments: 'domain/posts',
  post_reactions: 'domain/posts',
  post_link_previews: 'domain/posts',
  memory_hidden: 'domain/posts',

  // tags on photos (post photos and profile pictures)
  photo_tags: 'domain/photos',

  // visibility circles (who a post is shared with)
  visibility_circles: 'domain/circles',
  visibility_circle_members: 'domain/circles',

  // gifts
  gift_events: 'domain/gifts',
  gift_event_honorees: 'domain/gifts',
  gift_event_recipients: 'domain/gifts',
  gift_event_recipient_members: 'domain/gifts',
  gift_orders: 'domain/gifts',
  gift_order_participants: 'domain/gifts',
  gift_products: 'domain/gifts',
  gift_product_links: 'domain/gifts',
  gift_wishlists: 'domain/gifts',
  gift_wishlist_items: 'domain/gifts',
  gift_notes: 'domain/gifts',
  wishlist_shares: 'domain/gifts',
  wishlist_share_contacts: 'domain/gifts',

  // reminders and tasks
  reminders: 'domain/reminders',
  tasks: 'domain/reminders',

  // life events
  life_events: 'domain/life-events',
  life_event_contacts: 'domain/life-events',
  life_event_types: 'domain/life-events',

  // notifications: the list, preferences and push devices
  notifications: 'domain/notifications',
  user_notification_prefs: 'domain/notifications',
  user_notification_overrides: 'domain/notifications',
  push_subscriptions: 'domain/notifications',
  security_alerts: 'domain/notifications',

  // auth: accounts, tenants, sessions, passkeys, API tokens, invitations and permissions
  users: 'domain/auth',
  tenants: 'domain/auth',
  tenant_members: 'domain/auth',
  invitations: 'domain/auth',
  household_permissions: 'domain/auth',
  sessions: 'domain/auth',
  retired_refresh_tokens: 'domain/auth',
  passkeys: 'domain/auth',
  api_tokens: 'domain/auth',

  // portal (guests)
  portal_guests: 'domain/portal',
  portal_guest_contacts: 'domain/portal',
  portal_sessions: 'domain/portal',
  portal_share_links: 'domain/portal',

  book_jobs: 'domain/books',
  signage_screens: 'domain/signage',
  export_log: 'domain/export',

  // infrastructure
  audit_log: 'platform',
  access_log: 'platform',
  system_settings: 'platform',
  idempotency_keys: 'platform'
} as const satisfies Record<string, `domain/${string}` | 'platform'>;

export type Table = keyof typeof OWNERS;
