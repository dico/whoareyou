import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { ctxFromRequest } from '../../src/platform/ctx.ts';
import { UnauthorizedError } from '../../src/platform/errors.ts';

const user = {
  id: 5,
  uuid: 'u',
  homeTenantId: 1,
  tenantId: 2,
  email: 'a@b.c',
  role: 'member',
  isSystemAdmin: false,
  sessionId: 's'
};

const req = (fields: Partial<Request>) => fields as Request;

describe('ctxFromRequest', () => {
  it('describes a signed-in user in the active tenant', () => {
    expect(ctxFromRequest(req({ user, tenantId: 2, showSensitive: true }))).toEqual({
      tenantId: 2,
      actor: 'user',
      userId: 5,
      guestId: null,
      source: 'ui',
      showSensitive: true
    });
  });

  it('passes on the browser tab that sent the request, and only a plain id', () => {
    const headers = (tab: string) => ({ headers: { 'x-way-tab': tab } }) as Partial<Request>;
    expect(ctxFromRequest(req({ user, tenantId: 2, ...headers('3f2a-9c') })).tab).toBe('3f2a-9c');
    expect(ctxFromRequest(req({ user, tenantId: 2, ...headers('<script>') })).tab).toBeUndefined();
  });

  it('never shows sensitive content to API tokens', () => {
    const ctx = ctxFromRequest(
      req({ user, tenantId: 2, showSensitive: true, apiToken: { id: 1, name: 'ai', scope: {} } })
    );
    expect(ctx).toMatchObject({ actor: 'apiToken', source: 'api-token', showSensitive: false });
  });

  it('describes a portal guest', () => {
    const portal = {
      guestId: 9,
      guestUuid: 'g',
      tenantId: 2,
      contactIds: [1],
      displayName: 'Bestemor',
      sessionId: 's'
    };
    expect(ctxFromRequest(req({ portal }))).toMatchObject({
      tenantId: 2,
      actor: 'portalGuest',
      userId: null,
      guestId: 9,
      source: 'portal'
    });
  });

  it('refuses a request without a user or tenant', () => {
    expect(() => ctxFromRequest(req({}))).toThrow(UnauthorizedError);
  });
});
