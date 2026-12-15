import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';

export const callsRouter = Router();

callsRouter.use(requireMessagingUser);

callsRouter.get('/history', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id,
              c.call_id,
              c.conversation_id,
              c.caller_id,
              c.callee_id,
              c.call_type,
              c.room_name,
              c.status,
              c.end_reason,
              c.started_at,
              c.answered_at,
              c.ended_at,
              c.duration_sec,
              c.relay_synced_at,
              c.created_at,
              cu.display_name AS caller_name,
              cu.avatar_url AS caller_avatar_url,
              ru.display_name AS callee_name,
              ru.avatar_url AS callee_avatar_url
       FROM call_logs c
       LEFT JOIN users cu ON cu.id = c.caller_id
       LEFT JOIN users ru ON ru.id = c.callee_id
       WHERE c.caller_id = $1 OR c.callee_id = $1
       ORDER BY COALESCE(c.started_at, c.created_at) DESC
       LIMIT 100`,
      [req.user.id]
    );
    return res.status(200).json({ calls: rows });
  } catch (err) {
    return next(err);
  }
});

callsRouter.delete('/:callId', async (req, res, next) => {
  try {
    const callId = String(req.params.callId || '').trim();
    if (!callId) {
      return res.status(400).json({ error: 'callId is required' });
    }
    const { rowCount } = await pool.query(
      `DELETE FROM call_logs WHERE call_id = $1 AND (caller_id = $2 OR callee_id = $2)`,
      [callId, req.user.id]
    );
    return res.status(200).json({ ok: true, deleted: rowCount });
  } catch (err) {
    return next(err);
  }
});

callsRouter.delete('/', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM call_logs WHERE caller_id = $1 OR callee_id = $1`,
      [req.user.id]
    );
    return res.status(200).json({ ok: true, deleted: rowCount });
  } catch (err) {
    return next(err);
  }
});
