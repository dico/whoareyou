// Circles: named sets of household members who log in, used as who may see a post
// (visibility 'circle'). They give no other rights. Admins make and change them under
// Innstillinger; everyone picks from the circles they are in when writing a post. v1's
// routes (backend/src/routes/circles.js).
import { z } from 'zod';

/** GET /api/circles/mine: the circles you are in, for who may see a post. */
export const MyCircles = z.object({
  circles: z.array(z.object({ uuid: z.string(), name: z.string() }))
});
export type MyCircles = z.infer<typeof MyCircles>;

/** Someone in a circle: a household member who logs in. */
export const CircleMember = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable()
});
export type CircleMember = z.infer<typeof CircleMember>;

/** One circle in GET /api/circles (admins), with how many posts are shared with it. */
export const Circle = z.object({
  uuid: z.string(),
  name: z.string(),
  post_count: z.number().int(),
  members: z.array(CircleMember)
});
export type Circle = z.infer<typeof Circle>;

/** GET /api/circles (admins), by name. */
export const Circles = z.object({ circles: z.array(Circle) });
export type Circles = z.infer<typeof Circles>;

/** POST /api/circles and PUT /api/circles/:uuid: the name and who is in it (user uuids). */
export const CircleInput = z.object({
  name: z.string().trim().min(1).max(100),
  user_uuids: z.array(z.string())
});
export type CircleInput = z.infer<typeof CircleInput>;

/** POST /api/circles */
export const CircleCreated = z.object({ circle: z.object({ uuid: z.string(), name: z.string() }) });
export type CircleCreated = z.infer<typeof CircleCreated>;

/**
 * One member of the household in GET /api/auth/members (admins), as the circle form needs
 * it: only members with an email log in, so only they can be put in a circle.
 */
export const CircleCandidate = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  email: z.string().nullable(),
  avatar: z.string().nullable()
});
export type CircleCandidate = z.infer<typeof CircleCandidate>;

/** GET /api/auth/members (admins), read for the circle form. */
export const CircleCandidates = z.object({ members: z.array(CircleCandidate) });
export type CircleCandidates = z.infer<typeof CircleCandidates>;
