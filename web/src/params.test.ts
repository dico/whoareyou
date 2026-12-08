import { describe, expect, it } from 'vitest';
import { apiUrl } from '#lib/api/client.ts';
import { params } from './params.ts';

const matches = (name: keyof typeof params, value: string) =>
  !('issues' in (params[name]['~standard'].validate(value) as object));

describe('route params', () => {
  it('take UUIDs and ids', () => {
    expect(matches('uuid', '0b5e2c1a-4f3d-4c1b-9a8e-1234567890ab')).toBe(true);
    expect(matches('uuid', 'p-ella')).toBe(true);
    expect(matches('int', '42')).toBe(true);
  });

  it('refuse anything that could climb to another API path', () => {
    for (const bad of ['../auth/sessions?', '..', '.', 'a/b', 'a?b', 'a#b', 'a%2Fb', 'a\\b', '']) {
      expect(matches('uuid', bad), bad).toBe(false);
    }
    expect(matches('int', '1.5')).toBe(false);
    expect(matches('int', '../1')).toBe(false);
  });
});

describe('apiUrl', () => {
  it('passes ordinary paths and queries', () => {
    expect(apiUrl('/contacts/p-ella')).toBe('/api/contacts/p-ella');
    expect(apiUrl('/contacts?q=a.b%2F..')).toBe('/api/contacts?q=a.b%2F..');
    expect(apiUrl('/posts/x/view')).toBe('/api/posts/x/view');
  });

  it('refuses a path that leaves the one it was built for', () => {
    for (const bad of [
      '/contacts/../auth/sessions?',
      '/contacts/..',
      '/contacts/./x',
      '/contacts/%2e%2e/auth/sessions',
      '/contacts/.%2E/auth',
      '/contacts/..\\auth',
      '/contacts/a\\b',
      '/contacts/x#y',
      'contacts/x'
    ]) {
      expect(() => apiUrl(bad), bad).toThrow();
    }
  });
});
