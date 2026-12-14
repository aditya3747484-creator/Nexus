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
  sessionSecret: process.env.SESSION_SECRET || 'dev_only_change_in_production',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'nexus_sid',
  sessionTtlDays: Number.parseInt(process.env.SESSION_TTL_DAYS || '30', 10),
  relayUrl: (process.env.RELAY_URL || 'https://nexus-relay.aditya-nexus-2026.workers.dev').replace(/\/+$/, ''),
  relayJwtSecret: process.env.RELAY_JWT_SECRET || '',
  fedoraSyncSecret: process.env.FEDORA_SYNC_SECRET || ''
};

if (env.isProd) {
  for (const key of requiredInProd) {
    if (!process.env[key]) {
      throw new Error(`Missing required production environment variable: ${key}`);
    }
  }
}
