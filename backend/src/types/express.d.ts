// What the middleware puts on `req` (middleware/auth.js, tenant.js, portal-auth.js).
// New code should read these through ctxFromRequest (platform/ctx.ts).
export {};

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        uuid: string;
        homeTenantId: number;
        tenantId: number;
        email: string | null;
        role: string;
        isSystemAdmin: boolean;
        sessionId: string | null;
      };
      tenantId?: number;
      showSensitive?: boolean;
      apiToken?: { id: number; name: string; scope: unknown };
      portal?: {
        guestId: number;
        guestUuid: string;
        tenantId: number;
        contactIds: number[];
        displayName: string;
        sessionId: string;
      };
    }
  }
}
