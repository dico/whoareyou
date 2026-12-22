// The access log (S-10): what an account, an AI token or a portal guest read, for a period,
// as rows the app saves as CSV. A system admin sees every household
// (/api/system/access-log), a household admin their own (/api/auth/tenant/access-log).
// Backend: domain/auth/access-log.ts; docs/security.md «Access log».
import { z } from "zod";

export const AccessLogActorKind = z.enum(["user", "token", "guest"]);
export type AccessLogActorKind = z.infer<typeof AccessLogActorKind>;

/** Someone whose reads can be fetched. */
export const AccessLogActor = z.object({
  kind: AccessLogActorKind,
  /** The account's, token's or guest's uuid. */
  id: z.string(),
  name: z.string(),
  /** A token's account, and in the system view the household. */
  detail: z.string().nullable(),
});
export type AccessLogActor = z.infer<typeof AccessLogActor>;

/** GET …/access-log/actors */
export const AccessLogActors = z.object({ actors: z.array(AccessLogActor) });
export type AccessLogActors = z.infer<typeof AccessLogActors>;

/** GET …/access-log: one account (with its AI tokens), token or guest, from–to (ISO times). */
export const AccessLogQuery = z
  .object({
    kind: AccessLogActorKind,
    id: z.string().min(1).max(64),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
  })
  .refine((q) => q.from < q.to, {
    path: ["to"],
    message: "to must be after from",
  });
export type AccessLogQuery = z.infer<typeof AccessLogQuery>;

/** One call. Never the body or the query string. */
export const AccessLogRow = z.object({
  at: z.string(),
  /** The account (name or e-mail), also for its AI tokens' calls. */
  user: z.string().nullable(),
  token: z.string().nullable(),
  guest: z.string().nullable(),
  household: z.string().nullable(),
  method: z.string(),
  /** The route's pattern: /api/contacts/:uuid */
  route: z.string(),
  /** The ids in the address: «uuid=…» */
  ids: z.string(),
  status: z.number().int(),
  /** How many rows a list held; null for anything else. */
  rows: z.number().int().nullable(),
  ip: z.string().nullable(),
  /** ISO country code, LOCAL for the local network, null when not known. */
  country: z.string().nullable(),
  device: z.string().nullable(),
});
export type AccessLogRow = z.infer<typeof AccessLogRow>;

export const AccessLogExport = z.object({
  rows: z.array(AccessLogRow),
  /** More rows than one export holds (the first ones are given): pick a shorter period. */
  truncated: z.boolean(),
});
export type AccessLogExport = z.infer<typeof AccessLogExport>;
