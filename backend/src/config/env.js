import dotenv from 'dotenv';

dotenv.config({ path: new URL('../../../.env', import.meta.url).pathname });
dotenv.config();

const requiredInProd = ['DATABASE_URL', 'SESSION_SECRET'];

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number.parseInt(process.env.APP_PORT || '3000', 10),
  appOrigin: process.env.APP_ORIGIN || 'http://localhost:5173',
  trustProxy: Number.parseInt(process.env.TRUST_PROXY || '1', 10),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://nexus_app:nexus_dev_password@localhost:5432/nexus_chat',
  dbSslMode: (process.env.DB_SSL_MODE || '').trim().toLowerCase(),
  dbSslRejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
  sessionSecret: process.env.SESSION_SECRET || 'dev_only_change_in_production',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'nexus_sid',
  sessionTtlDays: Number.parseInt(process.env.SESSION_TTL_DAYS || '30', 10),
  relayUrl: (process.env.RELAY_URL || 'https://nexus-relay.aditya-nexus-2026.workers.dev').replace(/\/+$/, ''),
  relayJwtSecret: process.env.RELAY_JWT_SECRET || '',
  fedoraSyncSecret: process.env.FEDORA_SYNC_SECRET || '',
  totpEncryptionKey: process.env.TOTP_ENCRYPTION_KEY || ''
};

if (env.isProd) {
  for (const key of requiredInProd) {
    if (!process.env[key]) {
      throw new Error(`Missing required production environment variable: ${key}`);
    }
  }
}

// Non-fatal startup security diagnostics (warns without breaking optional services)
export function getSecurityEnvWarnings() {
  const warnings = [];
  if (env.isProd && env.sessionSecret.length < 32) {
    warnings.push('SESSION_SECRET is shorter than 32 characters (use a 32+ byte random string).');
  }
  if (env.isProd && !env.fedoraSyncSecret) {
    warnings.push('FEDORA_SYNC_SECRET is not set; secondary peer sync is falling back to SESSION_SECRET.');
  }
  if (env.isProd && !env.relayJwtSecret) {
    warnings.push('RELAY_JWT_SECRET is not set; cloud relay token verification may use fallback settings.');
  }
  const hasAnyB2 = Boolean(process.env.B2_KEY_ID || process.env.B2_APPLICATION_KEY || process.env.B2_BUCKET);
  const hasAllB2 = Boolean(process.env.B2_KEY_ID && process.env.B2_APPLICATION_KEY && process.env.B2_BUCKET);
  if (hasAnyB2 && !hasAllB2) {
    warnings.push('Backblaze B2 environment variables are partially configured.');
  }
  const hasAnyLivekit = Boolean(process.env.LIVEKIT_API_KEY || process.env.LIVEKIT_API_SECRET || process.env.LIVEKIT_URL);
  const hasAllLivekit = Boolean(process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET && process.env.LIVEKIT_URL);
  if (hasAnyLivekit && !hasAllLivekit) {
    warnings.push('LiveKit environment variables are partially configured.');
  }
  return warnings;
}

const _warnings = getSecurityEnvWarnings();
if (_warnings.length > 0) {
  for (const w of _warnings) {
    console.warn(`[SECURITY ENV WARNING] ${w}`);
  }
}
