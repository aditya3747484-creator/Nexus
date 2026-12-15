import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/session.js';
import { isUserConnected } from '../realtime/presence.js';

export const activityRouter = Router();

let schemaReady = false;
const liveActivityByUserId = new Map();

export async function ensureActivitySchema() {
  if (schemaReady) return;
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS activity_allowed BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS user_activity_logs (
      id BIGSERIAL PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tab TEXT NOT NULL,
      detail TEXT,
      disguised BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_user_activity_logs_user_created
      ON user_activity_logs (user_id, created_at DESC);
  `);
  schemaReady = true;
}

export function getLiveActivityForUser(userId) {
  return liveActivityByUserId.get(String(userId)) || null;
}

export function getAllLiveActivities() {
  return Array.from(liveActivityByUserId.values());
}

activityRouter.use(requireAuth);

// POST /api/activity/heartbeat — called by paired users as they navigate or enter/exit Disguised mode
activityRouter.post('/heartbeat', async (req, res, next) => {
  try {
    await ensureActivitySchema();
    const userId = String(req.user.id);
    const disguised = Boolean(req.body?.disguised);
    const rawTab = String(req.body?.tab || 'home').trim().slice(0, 48) || 'home';
    const tab = disguised ? 'disguised' : rawTab;
    const rawDetail = disguised
      ? 'In Disguised Mode'
      : String(req.body?.detail || '').trim().slice(0, 180);

    const prev = liveActivityByUserId.get(userId);
    const nowIso = new Date().toISOString();
    const changed = !prev || prev.tab !== tab || prev.disguised !== disguised || prev.detail !== rawDetail;

    const entry = {
      userId,
      tab,
      detail: rawDetail,
      disguised,
      updatedAt: nowIso
    };
    liveActivityByUserId.set(userId, entry);

    if (changed) {
      await pool.query(
        `INSERT INTO user_activity_logs (user_id, tab, detail, disguised)
         VALUES ($1, $2, $3, $4)`,
        [userId, tab, rawDetail || null, disguised]
      );
    }

    const io = req.app.get('io');
    if (io) {
      io.to('admins').emit('activity:update', entry);
      const { rows } = await pool.query(
        `SELECT p.id AS partner_id, p.activity_allowed
         FROM users u
         JOIN users p ON p.id = u.partner_id
         WHERE u.id = $1 AND p.is_active = TRUE
         LIMIT 1`,
        [userId]
      );
      const partner = rows[0];
      if (partner?.partner_id && partner.activity_allowed) {
        io.to(`user:${partner.partner_id}`).emit('activity:update', entry);
      }
    }

    return res.status(200).json({ ok: true, activity: entry });
  } catch (err) {
    return next(err);
  }
});

// GET /api/activity/partner — only accessible if current user has activity_allowed = TRUE (or admin)
activityRouter.get('/partner', async (req, res, next) => {
  try {
    await ensureActivitySchema();
    const { rows: meRows } = await pool.query(
      `SELECT id, role, partner_id, activity_allowed FROM users WHERE id = $1 LIMIT 1`,
      [req.user.id]
    );
    const me = meRows[0];
    if (!me) return res.status(404).json({ error: 'User not found.' });
    if (me.role !== 'admin' && !me.activity_allowed) {
      return res.status(403).json({ error: 'Activity tab access is not enabled for your account.' });
    }
    if (!me.partner_id) {
      return res.status(200).json({ partner: null, live: null, history: [] });
    }

    const [{ rows: pRows }, { rows: histRows }] = await Promise.all([
      pool.query(
        `SELECT id, username, display_name, avatar_url, last_seen_at
         FROM users WHERE id = $1 LIMIT 1`,
        [me.partner_id]
      ),
      pool.query(
        `SELECT id, tab, detail, disguised, created_at
         FROM user_activity_logs
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 35`,
        [me.partner_id]
      )
    ]);

    const partner = pRows[0] || null;
    const live = liveActivityByUserId.get(String(me.partner_id)) || (histRows[0]
      ? {
          userId: String(me.partner_id),
          tab: histRows[0].tab,
          detail: histRows[0].detail || '',
          disguised: Boolean(histRows[0].disguised),
          updatedAt: histRows[0].created_at
        }
      : null);

    return res.status(200).json({
      partner: partner
        ? {
            id: partner.id,
            username: partner.username,
            displayName: partner.display_name,
            avatarUrl: partner.avatar_url,
            lastSeenAt: partner.last_seen_at,
            isOnline: isUserConnected(partner.id)
          }
        : null,
      live,
      history: histRows || []
    });
  } catch (err) {
    return next(err);
  }
});
