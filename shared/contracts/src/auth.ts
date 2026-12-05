import { z } from 'zod';
import { Timestamp } from './common.ts';

/** GET /api/auth/me: the signed-in user in the active tenant. */
export const Me = z.object({
  user: z.object({
    uuid: z.string(),
    email: z.string().nullable(),
    first_name: z.string(),
    last_name: z.string(),
    role: z.enum(['admin', 'member']),
    is_system_admin: z.boolean(),
    language: z.string().nullable(),
    /** Thumbnail path of the linked contact's primary photo, under /uploads. */
    avatar: z.string().nullable(),
    linked_contact_uuid: z.string().nullable(),
    tenant_name: z.string().optional(),
    tenant_uuid: z.string().optional(),
    show_sensitive: z.boolean(),
    sensitive_until: Timestamp.nullable()
  })
});
export type Me = z.infer<typeof Me>;
