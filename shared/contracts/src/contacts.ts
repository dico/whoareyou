import { z } from 'zod';
import { Flag, Pagination, Timestamp } from './common.ts';

export const Visibility = z.enum(['shared', 'private']);

/** One row in GET /api/contacts. */
export const ContactListItem = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  nickname: z.string().nullable(),
  birth_day: z.number().int().nullable(),
  birth_month: z.number().int().nullable(),
  birth_year: z.number().int().nullable(),
  deceased_date: Timestamp.nullable(),
  is_favorite: Flag,
  last_contacted_at: Timestamp.nullable(),
  created_at: Timestamp,
  visibility: Visibility,
  is_sensitive: Flag,
  /** When the signed-in user last opened this person. */
  last_viewed_at: Timestamp.nullable(),
  /** Thumbnail path of the primary photo, under /uploads. */
  avatar: z.string().nullable()
});
export type ContactListItem = z.infer<typeof ContactListItem>;

/** GET /api/contacts?search&label&favorite&company&sort&order&page&limit */
export const ContactListResponse = z.object({
  contacts: z.array(ContactListItem),
  pagination: Pagination
});
export type ContactListResponse = z.infer<typeof ContactListResponse>;
