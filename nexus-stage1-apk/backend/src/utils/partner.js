import { pool } from '../db/pool.js';

export async function getPartnerId(userId) {
  const { rows } = await pool.query(
    `SELECT u.partner_id
     FROM users u
     JOIN users p ON p.id = u.partner_id
     WHERE u.id = $1 AND p.role = 'user'`,
    [userId]
  );
  return rows[0]?.partner_id || null;
}

export async function getActivePartnerId(userId) {
  const { rows } = await pool.query(
    `SELECT u.partner_id
     FROM users u
     JOIN users p ON p.id = u.partner_id
     WHERE u.id = $1 AND p.role = 'user' AND p.is_active = TRUE`,
    [userId]
  );
  return rows[0]?.partner_id || null;
}

export async function getPartnerUser(userId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.username, p.display_name, p.avatar_url, p.is_active
     FROM users u
     JOIN users p ON p.id = u.partner_id
     WHERE u.id = $1 AND p.role = 'user'
     LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

export async function getPairUserIds(userId) {
  const partnerId = await getPartnerId(userId);
  return partnerId ? [userId, partnerId] : [userId];
}

export function getPairKey(userId, partnerId) {
  if (!partnerId) return `solo:${userId}`;
  return [String(userId), String(partnerId)].sort().join(':');
}
