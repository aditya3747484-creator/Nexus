import express from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPairUserIds } from '../utils/partner.js';

export const soundboardRouter = express.Router();

soundboardRouter.use(requireMessagingUser);

soundboardRouter.get('/', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT id, user_id, name, emoji, mime_type, created_at
       FROM soundboard_clips
       WHERE user_id = ANY($1::uuid[])
       ORDER BY created_at DESC, id DESC`,
      [pairIds]
    );
    return res.json({
      clips: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        name: r.name,
        emoji: r.emoji,
        mimeType: r.mime_type,
        createdAt: r.created_at
      }))
    });
  } catch (err) {
    return next(err);
  }
});

soundboardRouter.get('/:id/audio', async (req, res, next) => {
  try {
    const clipId = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(clipId) || clipId <= 0) {
      return res.status(400).json({ error: 'Invalid sound clip ID.' });
    }
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      'SELECT mime_type, audio_base64 FROM soundboard_clips WHERE id = $1 AND user_id = ANY($2::uuid[])',
      [clipId, pairIds]
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'Sound clip not found.' });
    }
    const buf = Buffer.from(rows[0].audio_base64, 'base64');
    res.setHeader('Content-Type', rows[0].mime_type || 'audio/mpeg');
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(buf);
  } catch (err) {
    return next(err);
  }
});

soundboardRouter.post('/', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const emoji = String(req.body?.emoji || '🔊').trim().slice(0, 16) || '🔊';
    const mimeType = String(req.body?.mimeType || 'audio/mpeg').trim().slice(0, 80);
    let audioBase64 = String(req.body?.audioBase64 || '').trim();

    if (!name) {
      return res.status(400).json({ error: 'Sound name is required.' });
    }
    if (!audioBase64) {
      return res.status(400).json({ error: 'Audio file is required.' });
    }
    const commaIdx = audioBase64.indexOf(',');
    if (audioBase64.startsWith('data:') && commaIdx !== -1) {
      audioBase64 = audioBase64.slice(commaIdx + 1);
    }
    if (audioBase64.length > 6_000_000) {
      return res.status(400).json({ error: 'Audio file is too large (max ~4MB).' });
    }

    const { rows } = await pool.query(
      `INSERT INTO soundboard_clips (user_id, name, emoji, mime_type, audio_base64)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, name, emoji, mime_type, created_at`,
      [req.user.id, name, emoji, mimeType, audioBase64]
    );
    const r = rows[0];
    return res.status(201).json({
      clip: {
        id: r.id,
        userId: r.user_id,
        name: r.name,
        emoji: r.emoji,
        mimeType: r.mime_type,
        createdAt: r.created_at
      }
    });
  } catch (err) {
    return next(err);
  }
});

soundboardRouter.patch('/:id', async (req, res, next) => {
  try {
    const clipId = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(clipId) || clipId <= 0) {
      return res.status(400).json({ error: 'Invalid sound clip ID.' });
    }
    const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 80) : null;
    const emoji = req.body?.emoji !== undefined ? String(req.body.emoji).trim().slice(0, 16) : null;
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `UPDATE soundboard_clips
       SET name = COALESCE(NULLIF($2, ''), name),
           emoji = COALESCE(NULLIF($3, ''), emoji)
       WHERE id = $1 AND user_id = ANY($4::uuid[])
       RETURNING id, user_id, name, emoji, mime_type, created_at`,
      [clipId, name, emoji, pairIds]
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'Sound clip not found.' });
    }
    const r = rows[0];
    return res.json({
      clip: {
        id: r.id,
        userId: r.user_id,
        name: r.name,
        emoji: r.emoji,
        mimeType: r.mime_type,
        createdAt: r.created_at
      }
    });
  } catch (err) {
    return next(err);
  }
});

soundboardRouter.delete('/:id', async (req, res, next) => {
  try {
    const clipId = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(clipId) || clipId <= 0) {
      return res.status(400).json({ error: 'Invalid sound clip ID.' });
    }
    const pairIds = await getPairUserIds(req.user.id);
    await pool.query('DELETE FROM soundboard_clips WHERE id = $1 AND user_id = ANY($2::uuid[])', [clipId, pairIds]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
