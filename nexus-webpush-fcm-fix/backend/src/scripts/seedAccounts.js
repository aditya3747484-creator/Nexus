import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { pool } from '../db/pool.js';
import { hashPassword } from '../utils/crypto.js';

async function upsertAccount({ username, displayName, email, password, role }) {
  if (!username || !displayName || !password || password.length < 10) {
    throw new Error(`Invalid input for ${username || role}: password must be >= 10 characters.`);
  }

  const passwordHash = await hashPassword(password);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (role === 'user') {
      const { rows: existing } = await client.query(
        'SELECT id FROM users WHERE LOWER(username) = LOWER($1)',
        [username]
      );
      if (existing.length === 0) {
        const { rows: countRows } = await client.query(
          "SELECT COUNT(*)::int AS count FROM users WHERE role = 'user'"
        );
        if (countRows[0].count >= 2) {
          throw new Error('Cannot create more than 2 messaging user accounts.');
        }
      }
    }

    const { rows } = await client.query(
      `INSERT INTO users (username, email, display_name, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (username) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         email = COALESCE(EXCLUDED.email, users.email),
         password_hash = EXCLUDED.password_hash,
         updated_at = NOW()
       RETURNING id, username, role`,
      [username, email || null, displayName, passwordHash, role]
    );

    await client.query(
      'INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING',
      [rows[0].id]
    );

    await client.query('COMMIT');
    console.log(`Configured ${rows[0].role} account: ${rows[0].username}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    console.log('=== Nexus Chat Account Seeder ===');
    console.log('Creates or updates the separate admin account and the 2 messaging accounts.\n');

    const adminUser = (await rl.question('Admin username [nexus_admin]: ')).trim() || 'nexus_admin';
    const adminPass = await rl.question('Admin password (min 10 chars): ');
    await upsertAccount({
      username: adminUser,
      displayName: 'Administrator',
      email: null,
      password: adminPass,
      role: 'admin'
    });

    for (const idx of [1, 2]) {
      const createUser = (await rl.question(`\nConfigure messaging user #${idx}? (y/n) [y]: `)).trim().toLowerCase();
      if (createUser === 'n') continue;

      const username = (await rl.question(`User #${idx} username: `)).trim();
      const displayName = (await rl.question(`User #${idx} display name: `)).trim() || username;
      const email = (await rl.question(`User #${idx} email (optional): `)).trim();
      const password = await rl.question(`User #${idx} password (min 10 chars): `);

      await upsertAccount({
        username,
        displayName,
        email,
        password,
        role: 'user'
      });
    }

    console.log('\nAccount setup complete.');
  } finally {
    rl.close();
    await pool.end();
  }
}

main().catch(async (err) => {
  console.error('Seed failed:', err.message);
  await pool.end();
  process.exit(1);
});
