import crypto from 'node:crypto';
import { pool } from '../db/pool.js';
import { getPartnerId, getPairKey } from '../utils/partner.js';

export function registerGamesHandlers(io, socket) {
  const userId = socket.user?.id;
  if (!userId || socket.user?.role !== 'user') return;

  const displayName = socket.user.display_name || socket.user.username || 'Player';

  socket.on('games:chat_send', async (payload, ack) => {
    try {
      const text = String(payload?.text || '').trim().slice(0, 280);
      const gameKey = String(payload?.gameKey || 'lobby').slice(0, 32);
      const isReaction = Boolean(payload?.isReaction);
      if (!text) return;

      const partnerId = await getPartnerId(userId);
      const pairKey = getPairKey(userId, partnerId);
      const msg = {
        id: crypto.randomUUID(),
        gameKey,
        senderId: userId,
        senderName: displayName,
        text,
        isReaction,
        createdAt: new Date().toISOString()
      };

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          `SELECT state_json FROM couple_game_state WHERE pair_key = $1 AND game_key = 'game_chat' FOR UPDATE`,
          [pairKey]
        );
        const existing = Array.isArray(rows[0]?.state_json?.messages) ? rows[0].state_json.messages : [];
        const nextMessages = [...existing.slice(-119), msg];
        await client.query(
          `INSERT INTO couple_game_state (pair_key, game_key, state_json, updated_by, updated_at)
           VALUES ($1, 'game_chat', $2::jsonb, $3, NOW())
           ON CONFLICT (pair_key, game_key) DO UPDATE SET
             state_json = EXCLUDED.state_json,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [pairKey, JSON.stringify({ messages: nextMessages }), userId]
        );
        await client.query('COMMIT');
      } catch {
        await client.query('ROLLBACK').catch(() => {});
      } finally {
        client.release();
      }

      io.to(`user:${userId}`).emit('games:chat_message', msg);
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('games:chat_message', msg);
      }
      if (typeof ack === 'function') ack({ ok: true, message: msg });
    } catch {
      if (typeof ack === 'function') ack({ ok: false });
    }
  });

  socket.on('games:invite', async (payload) => {
    try {
      const gameKey = String(payload?.gameKey || '').slice(0, 32);
      const gameTitle = String(payload?.gameTitle || 'a game').slice(0, 60);
      if (!gameKey) return;
      const partnerId = await getPartnerId(userId);
      if (!partnerId) return;
      io.to(`user:${partnerId}`).emit('games:invited', {
        gameKey,
        gameTitle,
        fromId: userId,
        fromName: displayName,
        ts: Date.now()
      });
    } catch {
      // Ignore
    }
  });

  socket.on('games:draw_stroke', async (payload) => {
    try {
      if (!payload || typeof payload !== 'object') return;
      const partnerId = await getPartnerId(userId);
      const evt = {
        roundId: String(payload.roundId || '').slice(0, 64),
        stroke: payload.stroke,
        fromId: userId,
        senderSocketId: socket.id
      };
      socket.to(`user:${userId}`).emit('games:draw_stroke', evt);
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('games:draw_stroke', evt);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('games:draw_control', async (payload) => {
    try {
      if (!payload || typeof payload !== 'object') return;
      const partnerId = await getPartnerId(userId);
      const evt = {
        action: String(payload.action || '').slice(0, 16), // 'undo' | 'clear'
        roundId: String(payload.roundId || '').slice(0, 64),
        fromId: userId,
        senderSocketId: socket.id
      };
      socket.to(`user:${userId}`).emit('games:draw_control', evt);
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('games:draw_control', evt);
      }
    } catch {
      // Ignore
    }
  });
}
