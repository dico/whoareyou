// The server refuses to start in production with a JWT_SECRET anyone could know or guess
// (config/index.js). Dev takes the defaults.
import { afterEach, describe, expect, it, vi } from 'vitest';

const strong = 'k3v9'.repeat(16);

async function start(env: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries({ CORS_ORIGIN: 'https://way.example.com', ...env })) vi.stubEnv(name, value);
  return (await import('../../src/config/index.js')).assertProdSecrets() as void;
}
afterEach(() => vi.unstubAllEnvs());

describe('assertProdSecrets', () => {
  it.each([
    '',
    'change-me-in-production',
    'change-me-to-a-random-string',
    'dev-secret-change-me',
    'change-me-to-a-random-string-of-many-characters',
    'a'.repeat(31)
  ])('refuses JWT_SECRET «%s» in production', async (secret) => {
    await expect(start({ NODE_ENV: 'production', JWT_SECRET: secret })).rejects.toThrow('JWT_SECRET');
  });

  it('takes a long random one, and anything in dev', async () => {
    await expect(start({ NODE_ENV: 'production', JWT_SECRET: strong })).resolves.toBeUndefined();
    await expect(start({ NODE_ENV: 'development', JWT_SECRET: '' })).resolves.toBeUndefined();
  });
});
