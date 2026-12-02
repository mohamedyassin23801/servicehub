/**
 * Central configuration module.
 *
 * Every tunable value is read from environment variables (loaded from `.env`
 * by dotenv) so that secrets never live in source code and the same build can
 * run locally or in the cloud just by changing the environment.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const int = (name, fallback) => {
  const raw = process.env[name];
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
};

const bool = (name, fallback = false) => {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return ['1', 'true', 'yes'].includes(String(raw).toLowerCase());
};

const backendRoot = path.join(__dirname, '..', '..');

const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',

  server: {
    httpsPort: int('HTTPS_PORT', 3443),
    httpPort: int('HTTP_PORT', 3000),
    // Cloud mode: the platform's load balancer terminates TLS (HTTPS) and forwards
    // plain HTTP to the port in $PORT, adding X-Forwarded-Proto.
    behindProxy: bool('TLS_TERMINATED_BY_PROXY'),
    port: int('PORT', 0),
    trustProxy: int('TRUST_PROXY', 0),
    allowedOrigins: (process.env.ALLOWED_ORIGINS || process.env.RENDER_EXTERNAL_URL || 'https://localhost:3443')
      .split(',')
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter(Boolean),
    tlsKeyPath: path.resolve(backendRoot, process.env.TLS_KEY_PATH || 'certs/key.pem'),
    tlsCertPath: path.resolve(backendRoot, process.env.TLS_CERT_PATH || 'certs/cert.pem'),
    frontendDir: path.resolve(backendRoot, '..', 'frontend'),
  },

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: int('DB_PORT', 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'servicehub',
    // Cloud MySQL providers require TLS. DB_CA_CERT holds the provider's CA certificate
    // (PEM) so the server's identity is verified, not just encrypted.
    ssl: bool('DB_SSL')
      ? {
          rejectUnauthorized: true,
          ...(process.env.DB_CA_CERT ? { ca: process.env.DB_CA_CERT.replace(/\\n/g, '\n') } : {}),
        }
      : undefined,
    connectionLimit: int('DB_CONNECTION_LIMIT', 10),
  },

  security: {
    encryptionKey: process.env.DATA_ENCRYPTION_KEY || '',
    bcryptRounds: int('BCRYPT_ROUNDS', 12),
    sessionTtlMs: int('SESSION_TTL_MINUTES', 120) * 60 * 1000,
    sessionIdleMs: int('SESSION_IDLE_MINUTES', 30) * 60 * 1000,
    maxFailedLogins: int('MAX_FAILED_LOGINS', 5),
    lockoutMs: int('LOCKOUT_MINUTES', 15) * 60 * 1000,
  },

  cookies: {
    sessionName: 'sh_sid',
    themeName: 'sh_theme',
    recentName: 'sh_recent',
    // Secure is always on: the app is served over HTTPS (browsers also treat
    // https://localhost as a secure context during development).
    secure: true,
  },

  seed: {
    admin: {
      fullName: process.env.SEED_ADMIN_NAME || 'System Admin',
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    },
    employee: {
      fullName: process.env.SEED_EMPLOYEE_NAME || 'Support Employee',
      email: process.env.SEED_EMPLOYEE_EMAIL,
      password: process.env.SEED_EMPLOYEE_PASSWORD,
    },
  },
};

module.exports = config;
