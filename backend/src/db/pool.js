import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 12000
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
    serverTime: result.rows[0]?.server_time
  };
}
