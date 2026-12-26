import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerId, getPairUserIds, getPairKey } from '../utils/partner.js';

export const spaceRouter = Router();

spaceRouter.use(requireMessagingUser);

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_MEMORY_BYTES = 4 * 1024 * 1024;

function formatMemoryRow(row) {
  return {
    id: row.id,
    createdBy: row.created_by,
    authorName: row.author_name || '',
    title: row.title,
    caption: row.caption || '',
    memoryDate: row.memory_date,
    imageUrl: `/api/space/memories/${row.id}/image`,
    createdAt: row.created_at
  };
}

function formatJournalRow(row) {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name || '',
    title: row.title,
    content: row.content,
    moodTag: row.mood_tag || '',
    entryDate: row.entry_date,
    createdAt: row.created_at
  };
}

// ------------------------------------------------------------------------------
// Our Memories
// ------------------------------------------------------------------------------

spaceRouter.get('/memories', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT m.id, m.created_by, u.display_name AS author_name,
              m.title, m.caption, m.memory_date, m.created_at
       FROM memories m
       JOIN users u ON u.id = m.created_by
       WHERE m.created_by = ANY($1::uuid[])
       ORDER BY m.memory_date DESC, m.created_at DESC
       LIMIT 100`,
      [pairIds]
    );
    return res.status(200).json({ memories: rows.map(formatMemoryRow) });
  } catch (err) {
    return next(err);
  }
});

spaceRouter.get('/memories/:id/image', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT mime_type, image_data FROM memories WHERE id = $1 AND created_by = ANY($2::uuid[])`,
      [req.params.id, pairIds]
    );
    const row = rows[0];
    if (!row || !row.image_data) {
      return res.status(404).json({ error: 'Memory image not found.' });
    }
    res.setHeader('Content-Type', row.mime_type || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.status(200).send(row.image_data);
  } catch (err) {
    return next(err);
  }
});

spaceRouter.post('/memories', async (req, res, next) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 1000) : '';
  const memoryDate = typeof req.body?.memoryDate === 'string' && req.body.memoryDate ? req.body.memoryDate : null;
  const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
  const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';

  if (!title) {
    return res.status(400).json({ error: 'Memory title is required.' });
  }
  if (!ALLOWED_IMAGE_TYPES.has(mimeType) || !imageBase64) {
    return res.status(400).json({ error: 'Please select a valid photo.' });
  }

  const imageBuffer = Buffer.from(imageBase64, 'base64');
  if (imageBuffer.length === 0 || imageBuffer.length > MAX_MEMORY_BYTES) {
    return res.status(400).json({ error: 'Memory photo is too large (max 4 MB).' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO memories (created_by, title, caption, memory_date, mime_type, image_data)
       VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6)
       RETURNING id, created_by, title, caption, memory_date, created_at`,
      [req.user.id, title, caption || null, memoryDate, mimeType, imageBuffer]
    );
    const memory = formatMemoryRow({ ...rows[0], author_name: req.user.displayName });

    const partnerId = await getPartnerId(req.user.id);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('space:memory_created', { memory });
      if (partnerId) io.to(`user:${partnerId}`).emit('space:memory_created', { memory });
    }

    return res.status(201).json({ memory });
  } catch (err) {
    return next(err);
  }
});

spaceRouter.delete('/memories/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM memories WHERE id = $1 AND created_by = $2`,
      [req.params.id, req.user.id]
    );
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Memory not found or not yours.' });
    }
    const partnerId = await getPartnerId(req.user.id);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('space:memory_deleted', { id: req.params.id });
      if (partnerId) io.to(`user:${partnerId}`).emit('space:memory_deleted', { id: req.params.id });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------------------
// Shared Journal
// ------------------------------------------------------------------------------

spaceRouter.get('/journal', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT j.id, j.author_id, u.display_name AS author_name,
              j.title, j.content, j.mood_tag, j.entry_date, j.created_at
       FROM journal_entries j
       JOIN users u ON u.id = j.author_id
       WHERE j.author_id = ANY($1::uuid[])
       ORDER BY j.entry_date DESC, j.created_at DESC
       LIMIT 100`,
      [pairIds]
    );
    return res.status(200).json({ entries: rows.map(formatJournalRow) });
  } catch (err) {
    return next(err);
  }
});

spaceRouter.post('/journal', async (req, res, next) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 160) : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 10000) : '';
  const moodTag = typeof req.body?.moodTag === 'string' ? req.body.moodTag.trim().slice(0, 40) : '';
  const entryDate = typeof req.body?.entryDate === 'string' && req.body.entryDate ? req.body.entryDate : null;

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and journal content are required.' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO journal_entries (author_id, title, content, mood_tag, entry_date)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE))
       RETURNING id, author_id, title, content, mood_tag, entry_date, created_at`,
      [req.user.id, title, content, moodTag || null, entryDate]
    );
    const entry = formatJournalRow({ ...rows[0], author_name: req.user.displayName });

    const partnerId = await getPartnerId(req.user.id);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('space:journal_created', { entry });
      if (partnerId) io.to(`user:${partnerId}`).emit('space:journal_created', { entry });
    }

    return res.status(201).json({ entry });
  } catch (err) {
    return next(err);
  }
});

spaceRouter.delete('/journal/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM journal_entries WHERE id = $1 AND author_id = $2`,
      [req.params.id, req.user.id]
    );
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Journal entry not found or not yours.' });
    }
    const partnerId = await getPartnerId(req.user.id);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('space:journal_deleted', { id: req.params.id });
      if (partnerId) io.to(`user:${partnerId}`).emit('space:journal_deleted', { id: req.params.id });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Shared Calendar, Date-wise To-Do List, Reminders & Hub Notifications
spaceRouter.get('/planner', async (req, res, next) => {
  try {
    const partnerId = await getPartnerId(req.user.id);
    const pairKey = getPairKey(req.user.id, partnerId);
    const { rows } = await pool.query(
      `SELECT state_json, updated_by, updated_at FROM couple_game_state WHERE pair_key = $1 AND game_key = 'planner_v1'`,
      [pairKey]
    );
    const raw = rows[0]?.state_json || {};
    return res.status(200).json({
      planner: {
        events: Array.isArray(raw.events) ? raw.events : [],
        reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
        todos: Array.isArray(raw.todos) ? raw.todos : [],
        notifications: Array.isArray(raw.notifications) ? raw.notifications : []
      },
      updatedBy: rows[0]?.updated_by || null,
      updatedAt: rows[0]?.updated_at || null
    });
  } catch (err) {
    return next(err);
  }
});

spaceRouter.put('/planner', async (req, res, next) => {
  const input = req.body?.planner;
  if (!input || typeof input !== 'object') {
    return res.status(400).json({ error: 'Valid planner object is required.' });
  }
  const clean = {
    events: Array.isArray(input.events) ? input.events.slice(0, 300) : [],
    reminders: Array.isArray(input.reminders) ? input.reminders.slice(0, 300) : [],
    todos: Array.isArray(input.todos) ? input.todos.slice(0, 400) : [],
    notifications: Array.isArray(input.notifications) ? input.notifications.slice(0, 50) : []
  };
  try {
    const partnerId = await getPartnerId(req.user.id);
    const pairKey = getPairKey(req.user.id, partnerId);
    const { rows } = await pool.query(
      `INSERT INTO couple_game_state (pair_key, game_key, state_json, updated_by, updated_at)
       VALUES ($1, 'planner_v1', $2::jsonb, $3, NOW())
       ON CONFLICT (pair_key, game_key) DO UPDATE SET
         state_json = EXCLUDED.state_json,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING state_json, updated_by, updated_at`,
      [pairKey, JSON.stringify(clean), req.user.id]
    );
    const io = req.app.get('io');
    if (io) {
      let target = io.to(`user:${req.user.id}`);
      if (partnerId) target = target.to(`user:${partnerId}`);
      target.emit('planner:updated', {
        planner: rows[0].state_json,
        updatedBy: req.user.id,
        updatedAt: rows[0].updated_at
      });
    }
    return res.status(200).json({
      planner: rows[0].state_json,
      updatedBy: rows[0].updated_by,
      updatedAt: rows[0].updated_at
    });
  } catch (err) {
    return next(err);
  }
});

// Infinite Multimedia Scrapbook & Living Canvas — Journey (reuses couple_game_state)
spaceRouter.get('/journeys', async (req, res, next) => {
  try {
    const partnerId = await getPartnerId(req.user.id);
    const pairKey = getPairKey(req.user.id, partnerId);
    const { rows } = await pool.query(
      `SELECT state_json, updated_by, updated_at FROM couple_game_state WHERE pair_key = $1 AND game_key = 'journey_v1'`,
      [pairKey]
    );
    const raw = rows[0]?.state_json || {};
    return res.status(200).json({
      journeys: Array.isArray(raw.journeys) ? raw.journeys : [],
      updatedBy: rows[0]?.updated_by || null,
      updatedAt: rows[0]?.updated_at || null
    });
  } catch (err) {
    return next(err);
  }
});

spaceRouter.put('/journeys', async (req, res, next) => {
  const input = req.body?.journeys;
  if (!Array.isArray(input)) {
    return res.status(400).json({ error: 'Valid journeys array is required.' });
  }
  const clean = { journeys: input.slice(0, 40) };
  try {
    const partnerId = await getPartnerId(req.user.id);
    const pairKey = getPairKey(req.user.id, partnerId);
    const { rows } = await pool.query(
      `INSERT INTO couple_game_state (pair_key, game_key, state_json, updated_by, updated_at)
       VALUES ($1, 'journey_v1', $2::jsonb, $3, NOW())
       ON CONFLICT (pair_key, game_key) DO UPDATE SET
         state_json = EXCLUDED.state_json,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING state_json, updated_by, updated_at`,
      [pairKey, JSON.stringify(clean), req.user.id]
    );
    const io = req.app.get('io');
    if (io) {
      const payload = { journeys: clean.journeys, updatedBy: req.user.id, updatedAt: rows[0]?.updated_at };
      io.to(`user:${req.user.id}`).emit('journey:updated', payload);
      if (partnerId) io.to(`user:${partnerId}`).emit('journey:updated', payload);
    }
    return res.status(200).json({
      journeys: clean.journeys,
      updatedBy: req.user.id,
      updatedAt: rows[0]?.updated_at
    });
  } catch (err) {
    return next(err);
  }
});
