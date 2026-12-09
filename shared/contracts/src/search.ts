import { z } from 'zod';
import { Timestamp } from './common.ts';

/** GET /api/contacts/search/global?q=  (at most 10 people, 5 posts, 5 groups; empty under 2 characters) */
export const GlobalSearchResponse = z.object({
  contacts: z.array(
    z.object({
      uuid: z.string(),
      first_name: z.string(),
      last_name: z.string().nullable(),
      nickname: z.string().nullable(),
      /** Thumbnail path of the primary photo, under /uploads. */
      avatar: z.string().nullable(),
      /** The phone number or e-mail that matched, when it was not the name. */
      matched: z.string().nullable().optional()
    })
  ),
  posts: z.array(
    z.object({
      uuid: z.string(),
      /** Cut to 120 characters. */
      body: z.string(),
      post_date: Timestamp,
      /** The person the post is about, if any. */
      about: z
        .object({ uuid: z.string(), first_name: z.string(), last_name: z.string().nullable() })
        .nullable()
    })
  ),
  /** Groups (the table is still called companies). */
  companies: z.array(
    z.object({
      uuid: z.string(),
      name: z.string(),
      industry: z.string().nullable(),
      type: z.string(),
      logo_path: z.string().nullable()
    })
  )
});
export type GlobalSearchResponse = z.infer<typeof GlobalSearchResponse>;
