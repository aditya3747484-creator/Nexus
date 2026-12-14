import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerId, getPairUserIds } from '../utils/partner.js';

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
