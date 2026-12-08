import { describe, expect, it } from 'vitest';
import { redirectFor } from './redirects.ts';

describe('redirectFor', () => {
  it("sends v1's pages to the same page in the app", () => {
    expect(redirectFor('/timeline')).toBe('/');
    expect(redirectFor('/admin/labels')).toBe('/settings/labels');
    expect(redirectFor('/admin/signage')).toBe('/settings/signage');
    expect(redirectFor('/admin/export-data')).toBe('/settings/export');
    expect(redirectFor('/admin/duplicates')).toBe('/settings/cleanup');
    expect(redirectFor('/admin/consistency')).toBe('/settings/cleanup?tab=relations');
    expect(redirectFor('/admin/addresses')).toBe('/settings/cleanup?tab=addresses');
    expect(redirectFor('/admin/relationships')).toBe('/settings/cleanup?tab=family');
    expect(redirectFor('/admin/tenant')).toBe('/settings/household');
    expect(redirectFor('/gifts/planning')).toBe('/gifts');
  });

  it("opens a person's posts as the tab on their page", () => {
    expect(redirectFor('/contacts/0b5e/posts')).toBe('/contacts/0b5e?tab=timeline');
  });

  it('keeps the query, but the target decides its own', () => {
    expect(redirectFor('/timeline', '?post=p1')).toBe('/?post=p1');
    expect(redirectFor('/contacts/0b5e/posts', '?post=p1')).toBe(
      '/contacts/0b5e?post=p1&tab=timeline'
    );
    expect(redirectFor('/admin/consistency', '?tab=people')).toBe(
      '/settings/cleanup?tab=relations'
    );
  });

  it('takes away /v2, where the app lived before the switch', () => {
    expect(redirectFor('/v2')).toBe('/');
    expect(redirectFor('/v2/')).toBe('/');
    expect(redirectFor('/v2/contacts/0b5e', '?tab=photos')).toBe('/contacts/0b5e?tab=photos');
    expect(redirectFor('/v2/timeline', '?post=p1')).toBe('/?post=p1');
    expect(redirectFor('/v2x')).toBeNull();
  });

  it('never leaves the site from /v2', () => {
    const here = 'https://app.example';
    const cases = [
      '/v2//evil.com',
      '/v2///evil.com/x',
      '/v2/\\evil.com',
      '/v2/\\\\evil.com',
      '/v2//\\evil.com',
      '/v2/\t/evil.com',
      '/v2/%2Fevil.com',
      '/v2/%2F%2Fevil.com',
      '/v2/%5Cevil.com',
      '/v2/%5C%5Cevil.com',
      '/v2//%2Fevil.com'
    ];
    for (const path of cases) {
      const to = redirectFor(path, '?a=1') ?? '';
      expect(to, path).toMatch(/^\/[^/\\]/);
      expect(new URL(to, here).origin, path).toBe(here);
    }
    expect(redirectFor('/v2//evil.com')).toBe('/evil.com');
    expect(redirectFor('/v2/\\evil.com', '?a=1')).toBe('/evil.com?a=1');
    expect(redirectFor('/v2//timeline', '?post=p1')).toBe('/?post=p1');
  });

  it('accepts a trailing slash', () => {
    expect(redirectFor('/timeline/')).toBe('/');
  });

  it('leaves everything else alone', () => {
    expect(redirectFor('/')).toBeNull();
    expect(redirectFor('/contacts/0b5e')).toBeNull();
    expect(redirectFor('/nowhere')).toBeNull();
    expect(redirectFor('/admin/integrations')).toBeNull();
  });
});
