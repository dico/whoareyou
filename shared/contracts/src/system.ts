import { z } from 'zod';

/** GET /api/health (no auth). 503 with status "error" when the database is down. */
export const HealthResponse = z.object({
  status: z.literal('ok'),
  version: z.string(),
  environment: z.string()
});
export type HealthResponse = z.infer<typeof HealthResponse>;
