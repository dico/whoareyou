const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

/**
 * Assert that required production secrets are set. Called from index.js at
 * server boot — NOT at module import time, because knex CLI (migrations,
 * seeds) and other scripts import this file too, and they don't care about
 * CORS / JWT. Throwing at import made the container crash-loop during
 * migrations if CORS_ORIGIN wasn't set.
 *
 * The guards are only active in NODE_ENV=production. Dev keeps permissive
 * defaults.
 */
export function assertProdSecrets() {
  if (!isProd) return;
  // The examples in this repo (.env.example, docker-compose.yml) all say «change-me», and
  // anyone can read them; a short one can be guessed from a single token.
  const secret = process.env.JWT_SECRET || '';
  if (secret.length < 32 || /change-me/i.test(secret)) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters in production (openssl rand -hex 32)');
  }
  if (!process.env.CORS_ORIGIN) {
    throw new Error('CORS_ORIGIN must be set in production (comma-separated list of allowed origins, not "*")');
  }
  if (process.env.CORS_ORIGIN.trim() === '*') {
    throw new Error('CORS_ORIGIN cannot be "*" in production — credentialed requests with a wildcard origin are unsafe');
  }
}

export const config = {
  env,
  port: parseInt(process.env.PORT || '3000', 10),

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME || 'whoareyou',
  },

  jwt: {
    // Dev gets a predictable default so local setup Just Works — the string
    // here is matched by the prod guard above to reject it. Don't change
    // this value casually; existing dev tokens were signed with it and
    // would become invalid, logging everyone out of the dev stack.
    secret: process.env.JWT_SECRET || 'change-me-in-production',
    expiresIn: '15m',
  },

  session: {
    refreshExpiresInDays: 30,
    trustedRefreshExpiresInDays: 365,
    maxPerUser: 10,
    cleanupIntervalMs: 60 * 60 * 1000, // 1 hour
  },

  cors: {
    // Dev default: permissive so `npm run dev` on any port works out of the
    // box. Prod is required to be explicit (enforced above).
    origin: process.env.CORS_ORIGIN || '*',
  },

  // WebAuthn / Passkeys
  webauthn: {
    rpName: process.env.WEBAUTHN_RP_NAME || 'WhoareYou',
    rpID: process.env.WEBAUTHN_RP_ID || process.env.VIRTUAL_HOST || 'localhost',
    origin: process.env.WEBAUTHN_ORIGIN || (process.env.VIRTUAL_HOST ? `https://${process.env.VIRTUAL_HOST}` : 'http://localhost:8080'),
  },

  // Trusted IP ranges — 2FA is not required from these networks
  // Comma-separated CIDR or single IPs: "192.168.1.0/24,10.0.0.0/8"
  trustedIpRanges: process.env.TRUSTED_IP_RANGES || '',

  // The external reverse proxy's address as the container sees it (addresses or CIDR,
  // comma-separated): only the client address it reports counts (http/client-ip.ts).
  // Unset: any private address.
  trustedProxies: process.env.TRUSTED_PROXIES || '',

  // The family portal for guests (/api/portal, the portal's fallback on /uploads, the
  // guests' digest e-mails). Off until the app has portal pages again (docs/portal.md,
  // docs/todo.md, phase 8); PORTAL_ENABLED=true turns it on. The data and /api/portal-admin stay.
  portal: {
    enabled: process.env.PORTAL_ENABLED === 'true',
  },

  uploads: {
    dir: process.env.UPLOADS_DIR || '/app/uploads',
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 100 * 1024 * 1024, // 100 MB (videos)
    image: {
      maxWidth: 1920,
      thumbnailSize: 200,
      avatarSize: 80,
      quality: 80,
    },
  },
};
