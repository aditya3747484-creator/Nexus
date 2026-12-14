import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';

export const statusRouter = Router();

statusRouter.use(requireMessagingUser);

async function getPartnerId(currentUserId) {
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE role = 'user' AND id <> $1 ORDER BY created_at ASC LIMIT 1`,
    [currentUserId]
  );
  return rows[0]?.id || null;
}

function formatLiveStatus(row) {
  if (!row) {
    return {
      moodEmoji: null,
      moodLabel: null,
      floatingNote: null,
      floatingExpiresAt: null,
      updatedAt: null
    };
  }

  const now = Date.now();
  const expiresAt = row.floating_expires_at ? new Date(row.floating_expires_at).getTime() : null;
  const noteActive = Boolean(row.floating_note) && (!expiresAt || expiresAt > now);

  return {
    moodEmoji: row.mood_emoji || null,
    moodLabel: row.mood_label || null,
    floatingNote: noteActive ? row.floating_note : null,
    floatingExpiresAt: noteActive ? row.floating_expires_at : null,
    updatedAt: row.updated_at || null
  };
}

async function fetchBothStatuses(userId, partnerId) {
  const ids = partnerId ? [userId, partnerId] : [userId];
  const { rows } = await pool.query(
    `SELECT user_id, mood_emoji, mood_label, floating_note, floating_expires_at, updated_at
     FROM user_live_status
     WHERE user_id = ANY($1::uuid[])`,
    [ids]
  );
  const byId = new Map(rows.map((r) => [r.user_id, r]));
  return {
    mine: formatLiveStatus(byId.get(userId)),
    partner: partnerId ? formatLiveStatus(byId.get(partnerId)) : null
  };
}

statusRouter.get('/live', async (req, res, next) => {
  try {
    const partnerId = await getPartnerId(req.user.id);
    const statuses = await fetchBothStatuses(req.user.id, partnerId);
    return res.status(200).json(statuses);
  } catch (err) {
    return next(err);
  }
});

statusRouter.put('/mood', async (req, res, next) => {
  const moodEmoji = typeof req.body?.moodEmoji === 'string' ? req.body.moodEmoji.trim().slice(0, 16) : '';
  const moodLabel = typeof req.body?.moodLabel === 'string' ? req.body.moodLabel.trim().slice(0, 40) : '';

  try {
    await pool.query(
      `INSERT INTO user_live_status (user_id, mood_emoji, mood_label, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET mood_emoji = EXCLUDED.mood_emoji,
           mood_label = EXCLUDED.mood_label,
           updated_at = NOW()`,
      [req.user.id, moodEmoji || null, moodLabel || null]
    );

    const partnerId = await getPartnerId(req.user.id);
    const statuses = await fetchBothStatuses(req.user.id, partnerId);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('status:live_updated', {
        userId: req.user.id,
        status: statuses.mine
      });
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('status:live_updated', {
          userId: req.user.id,
          status: statuses.mine
        });
      }
    }

    return res.status(200).json({ status: statuses.mine });
  } catch (err) {
    return next(err);
  }
});

statusRouter.put('/floating', async (req, res, next) => {
  const note = typeof req.body?.floatingNote === 'string' ? req.body.floatingNote.trim().slice(0, 160) : '';
  const expiresInMinutes = req.body?.expiresInMinutes;

  let expiresAt = null;
  if (note && typeof expiresInMinutes === 'number' && expiresInMinutes > 0 && expiresInMinutes <= 1440) {
    expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString();
  }

  try {
    await pool.query(
      `INSERT INTO user_live_status (user_id, floating_note, floating_expires_at, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET floating_note = EXCLUDED.floating_note,
           floating_expires_at = EXCLUDED.floating_expires_at,
           updated_at = NOW()`,
      [req.user.id, note || null, note ? expiresAt : null]
    );

    const partnerId = await getPartnerId(req.user.id);
    const statuses = await fetchBothStatuses(req.user.id, partnerId);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('status:live_updated', {
        userId: req.user.id,
        status: statuses.mine
      });
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('status:live_updated', {
          userId: req.user.id,
          status: statuses.mine
        });
      }
    }

    return res.status(200).json({ status: statuses.mine });
  } catch (err) {
    return next(err);
  }
});
