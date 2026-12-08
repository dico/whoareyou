// What an API token may do (utils/api-token-policy.js): POST routes that delete or set
// things aside stay human actions, like DELETE itself.
import { describe, expect, it } from 'vitest';
import { checkApiTokenAccess } from '../../src/utils/api-token-policy.js';

describe('checkApiTokenAccess', () => {
  it.each([
    '/api/gifts/products/0b9f6a3e-1111-4222-8333-944455556666/merge',
    '/api/gifts/products/0B9F6A3E-1111-4222-8333-944455556666/MERGE',
    '/api/gifts//products/abc/merge/',
    '/api/relationships/suggestions/dismiss',
    '/api/relationships/suggestions/%64ismiss',
    '/api/contacts/tools/merge',
    '/api/addresses/merge'
  ])('refuses POST %s', (url) => {
    expect(checkApiTokenAccess('POST', url, 'write')).toBe('Operation not available to API tokens');
  });

  it.each(['/api/gifts/products', '/api/gifts/products/abc', '/api/relationships', '/api/relationships/suggestions/restore'])(
    'allows POST %s with a write token',
    (url) => {
      expect(checkApiTokenAccess('POST', url, 'write')).toBeNull();
    }
  );
});
