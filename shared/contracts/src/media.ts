import { z } from 'zod';

/**
 * GET /api/media/remote-image?url=: a picture dragged in from another site (Facebook), fetched
 * by the server so the browser's CORS rules do not stop it. Answers with the image itself.
 */
export const RemoteImageQuery = z.object({
  url: z
    .string()
    .trim()
    .max(4000)
    .refine((v) => /^https?:\/\//i.test(v), 'Not a web address')
});
export type RemoteImageQuery = z.infer<typeof RemoteImageQuery>;
