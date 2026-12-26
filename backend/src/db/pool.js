import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

function isLocalDbHost(connectionString) {
  try {
    const u = new URL(connectionString);
    const host = (u.hostname || '').toLowerCase();
    return (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === 'postgres' ||
      host === 'nexus-postgres' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    );
  } catch {
    return false;
  }
}

function getDbSslConfig(connectionString) {
  if (env.dbSslMode === 'disable') return false;

  let urlSslMode = '';
  try {
    urlSslMode = (new URL(connectionString).searchParams.get('sslmode') || '').toLowerCase();
  } catch {
    // ignore malformed URL; pg will report it
  }

  if (urlSslMode === 'disable') return false;

  const explicitlyRequired =
    env.dbSslMode === 'require' ||
    env.dbSslMode === 'verify-full' ||
    urlSslMode === 'require' ||
    urlSslMode === 'verify-full' ||
    urlSslMode === 'verify-ca';

  const remoteHost = !isLocalDbHost(connectionString);

  if (explicitlyRequired || remoteHost) {
    return {
      rejectUnauthorized: env.dbSslRejectUnauthorized
    };
  }

  return undefined;
}

const sslConfig = getDbSslConfig(env.databaseUrl);

export const dbTlsStatus = {
  enabled: Boolean(sslConfig),
  rejectUnauthorized: sslConfig ? Boolean(sslConfig.rejectUnauthorized) : false,
  isLocal: isLocalDbHost(env.databaseUrl)
};

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 12000,
  ...(sslConfig ? { ssl: sslConfig } : {})
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

export async function checkDatabaseHealth() {
  const start = Date.now();
  const result = await pool.query('SELECT 1 AS ok, NOW() AS server_time');
  return {
    connected: result.rows[0]?.ok === 1,
    latencyMs: Date.now() - start,
    serverTime: result.rows[0]?.server_time,
    tls: dbTlsStatus
  };
}
