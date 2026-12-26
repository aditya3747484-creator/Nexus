import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerId, getPairKey } from '../utils/partner.js';

export const gamesRouter = Router();

gamesRouter.use(requireMessagingUser);

const ALLOWED_GAME_KEYS = new Set([
  'tictactoe',
  'chess',
  'connect4',
  'rps',
  'hangman',
  'quiz',
  'truth_dare',
  'memory',
  'reversi',
  'gomoku'
]);

gamesRouter.get('/:gameKey', async (req, res, next) => {
  const { gameKey } = req.params;
  if (!ALLOWED_GAME_KEYS.has(gameKey)) {
    return res.status(400).json({ error: 'Unknown game.' });
  }
  try {
    const partnerId = await getPartnerId(req.user.id);
    const pairKey = getPairKey(req.user.id, partnerId);
    const { rows } = await pool.query(
      `SELECT state_json, updated_by, updated_at FROM couple_game_state WHERE pair_key = $1 AND game_key = $2`,
      [pairKey, gameKey]
    );
    return res.status(200).json({
      gameKey,
      state: rows[0]?.state_json || null,
      updatedBy: rows[0]?.updated_by || null,
      updatedAt: rows[0]?.updated_at || null
    });
  } catch (err) {
    return next(err);
  }
});

gamesRouter.put('/:gameKey', async (req, res, next) => {
  const { gameKey } = req.params;
  if (!ALLOWED_GAME_KEYS.has(gameKey)) {
    return res.status(400).json({ error: 'Unknown game.' });
  }
  const state = req.body?.state;
  if (!state || typeof state !== 'object') {
    return res.status(400).json({ error: 'Valid game state object is required.' });
  }
  try {
    const partnerId = await getPartnerId(req.user.id);
    const pairKey = getPairKey(req.user.id, partnerId);
    const { rows } = await pool.query(
      `INSERT INTO couple_game_state (pair_key, game_key, state_json, updated_by, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, NOW())
       ON CONFLICT (pair_key, game_key) DO UPDATE SET
         state_json = EXCLUDED.state_json,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING state_json, updated_by, updated_at`,
      [pairKey, gameKey, JSON.stringify(state), req.user.id]
    );
    const io = req.app.get('io');
    if (io) {
      let target = io.to(`user:${req.user.id}`);
      if (partnerId) target = target.to(`user:${partnerId}`);
      target.emit('games:state_updated', {
        gameKey,
        state: rows[0].state_json,
        updatedBy: req.user.id,
        updatedAt: rows[0].updated_at
      });
    }
    return res.status(200).json({
      gameKey,
      state: rows[0].state_json,
      updatedBy: rows[0].updated_by,
      updatedAt: rows[0].updated_at
    });
  } catch (err) {
    return next(err);
  }
});
