import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAdmin, requireAuth, requireMessagingUser } from '../middleware/session.js';

export const adminChatRouter = Router();

let adminChatSchemaReady = false;
export async function ensureAdminChatSchema() {
  if (adminChatSchemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_notes (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'Note',
      content TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      status TEXT NOT NULL DEFAULT 'open',
      is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
      source_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      source_username TEXT,
      source_message_id BIGINT,
      created_by UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS admin_chat_messages (
      id BIGSERIAL PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_role TEXT NOT NULL,
      body TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'chat',
      enquiry_category TEXT,
      enquiry_status TEXT,
      saved_to_note_id BIGINT REFERENCES admin_notes(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_admin_chat_user_created ON admin_chat_messages(user_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_admin_notes_pinned_updated ON admin_notes(is_pinned DESC, updated_at DESC);
  `);
  adminChatSchemaReady = true;
}

function mapChatMessage(row) {
  return {
    id: Number(row.id),
    userId: row.user_id,
    senderId: row.sender_id,
    senderRole: row.sender_role,
    senderUsername: row.sender_username || null,
    senderDisplayName: row.sender_display_name || null,
    body: row.body,
    messageType: row.message_type || 'chat',
    enquiryCategory: row.enquiry_category || null,
    enquiryStatus: row.enquiry_status || null,
    savedToNoteId: row.saved_to_note_id ? Number(row.saved_to_note_id) : null,
    createdAt: row.created_at
  };
}

function mapNote(row) {
  return {
    id: Number(row.id),
    title: row.title,
    content: row.content,
    category: row.category || 'general',
    status: row.status || 'open',
    isPinned: Boolean(row.is_pinned),
    sourceUserId: row.source_user_id || null,
    sourceUsername: row.source_username || null,
    sourceMessageId: row.source_message_id ? Number(row.source_message_id) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

adminChatRouter.use(requireAuth);

// ── User Endpoints ──
adminChatRouter.get('/messages', requireMessagingUser, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const { rows } = await pool.query(
      `SELECT m.*, u.username AS sender_username, u.display_name AS sender_display_name
       FROM admin_chat_messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.user_id = $1
       ORDER BY m.created_at ASC, m.id ASC
       LIMIT 300`,
      [req.user.id]
    );
    return res.status(200).json({ messages: rows.map(mapChatMessage) });
  } catch (err) {
    return next(err);
  }
});

adminChatRouter.post('/messages', requireMessagingUser, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const body = String(req.body?.body || '').trim();
    if (!body) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    const messageType = req.body?.messageType === 'enquiry' ? 'enquiry' : 'chat';
    const allowedCats = new Set(['feature', 'bug', 'access', 'general']);
    const enquiryCategory =
      messageType === 'enquiry'
        ? allowedCats.has(req.body?.enquiryCategory)
          ? req.body.enquiryCategory
          : 'general'
        : null;
    const enquiryStatus = messageType === 'enquiry' ? 'open' : null;

    const { rows } = await pool.query(
      `INSERT INTO admin_chat_messages (user_id, sender_id, sender_role, body, message_type, enquiry_category, enquiry_status)
       VALUES ($1, $2, 'user', $3, $4, $5, $6)
       RETURNING *`,
      [req.user.id, req.user.id, body, messageType, enquiryCategory, enquiryStatus]
    );
    const msg = mapChatMessage({
      ...rows[0],
      sender_username: req.user.username,
      sender_display_name: req.user.displayName
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).to('admins').emit('admin_chat:message', msg);
    }
    return res.status(201).json({ message: msg });
  } catch (err) {
    return next(err);
  }
});

// ── Admin Chat Threads & Replies ──
adminChatRouter.get('/threads', requireAdmin, async (_req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const { rows } = await pool.query(`
      SELECT
        u.id,
        u.username,
        u.display_name AS "displayName",
        u.is_active AS "isActive",
        COUNT(m.id)::int AS "messageCount",
        COUNT(m.id) FILTER (WHERE m.message_type = 'enquiry' AND (m.enquiry_status IS NULL OR m.enquiry_status = 'open'))::int AS "openEnquiries",
        MAX(m.created_at) AS "lastMessageAt",
        (SELECT body FROM admin_chat_messages lm WHERE lm.user_id = u.id ORDER BY lm.created_at DESC, lm.id DESC LIMIT 1) AS "lastMessageBody",
        (SELECT message_type FROM admin_chat_messages lm WHERE lm.user_id = u.id ORDER BY lm.created_at DESC, lm.id DESC LIMIT 1) AS "lastMessageType"
      FROM users u
      LEFT JOIN admin_chat_messages m ON m.user_id = u.id
      WHERE u.role = 'user'
      GROUP BY u.id
      ORDER BY MAX(m.created_at) DESC NULLS LAST, u.username ASC
    `);
    return res.status(200).json({ threads: rows });
  } catch (err) {
    return next(err);
  }
});

adminChatRouter.get('/threads/:userId/messages', requireAdmin, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const userId = String(req.params.userId || '').trim();
    const { rows } = await pool.query(
      `SELECT m.*, u.username AS sender_username, u.display_name AS sender_display_name
       FROM admin_chat_messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.user_id = $1
       ORDER BY m.created_at ASC, m.id ASC
       LIMIT 400`,
      [userId]
    );
    return res.status(200).json({ messages: rows.map(mapChatMessage) });
  } catch (err) {
    return next(err);
  }
});

adminChatRouter.post('/threads/:userId/messages', requireAdmin, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const userId = String(req.params.userId || '').trim();
    const body = String(req.body?.body || '').trim();
    if (!body) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    const { rows: userRows } = await pool.query(`SELECT id FROM users WHERE id = $1 LIMIT 1`, [userId]);
    if (!userRows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const messageType = req.body?.messageType === 'enquiry' ? 'enquiry' : 'chat';
    const allowedCats = new Set(['feature', 'bug', 'access', 'general']);
    const enquiryCategory =
      messageType === 'enquiry'
        ? allowedCats.has(req.body?.enquiryCategory)
          ? req.body.enquiryCategory
          : 'general'
        : null;
    const enquiryStatus = messageType === 'enquiry' ? 'open' : null;

    const { rows } = await pool.query(
      `INSERT INTO admin_chat_messages (user_id, sender_id, sender_role, body, message_type, enquiry_category, enquiry_status)
       VALUES ($1, $2, 'admin', $3, $4, $5, $6)
       RETURNING *`,
      [userId, req.user.id, body, messageType, enquiryCategory, enquiryStatus]
    );
    const msg = mapChatMessage({
      ...rows[0],
      sender_username: req.user.username,
      sender_display_name: req.user.displayName || 'Administrator'
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${userId}`).to('admins').emit('admin_chat:message', msg);
    }
    return res.status(201).json({ message: msg });
  } catch (err) {
    return next(err);
  }
});

// ── Save Message / Enquiry to Admin Notes ──
adminChatRouter.post('/messages/:id/add-to-notes', requireAdmin, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const msgId = Number(req.params.id);
    if (!Number.isFinite(msgId)) {
      return res.status(400).json({ error: 'Invalid message id.' });
    }
    const { rows: msgRows } = await pool.query(
      `SELECT m.*, u.username AS thread_username, u.display_name AS thread_display_name
       FROM admin_chat_messages m
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.id = $1 LIMIT 1`,
      [msgId]
    );
    const msg = msgRows[0];
    if (!msg) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    if (msg.saved_to_note_id) {
      const { rows: existingNotes } = await pool.query(`SELECT * FROM admin_notes WHERE id = $1 LIMIT 1`, [msg.saved_to_note_id]);
      if (existingNotes[0]) {
        return res.status(200).json({ note: mapNote(existingNotes[0]), alreadySaved: true });
      }
    }

    const customTitle = String(req.body?.title || '').trim();
    const category = msg.enquiry_category || (msg.message_type === 'enquiry' ? 'enquiry' : 'general');
    const title =
      customTitle ||
      `${msg.message_type === 'enquiry' ? 'Enquiry' : 'Chat Note'} from @${msg.thread_username || 'user'}`;

    const { rows: noteRows } = await pool.query(
      `INSERT INTO admin_notes (title, content, category, status, is_pinned, source_user_id, source_username, source_message_id, created_by)
       VALUES ($1, $2, $3, 'open', FALSE, $4, $5, $6, $7)
       RETURNING *`,
      [title, msg.body, category, msg.user_id, msg.thread_username || null, msg.id, req.user.id]
    );
    const note = mapNote(noteRows[0]);

    await pool.query(
      `UPDATE admin_chat_messages
       SET saved_to_note_id = $1,
           enquiry_status = CASE WHEN message_type = 'enquiry' THEN 'noted' ELSE enquiry_status END
       WHERE id = $2`,
      [note.id, msg.id]
    );

    const io = req.app.get('io');
    if (io) {
      io.to('admins').emit('admin_notes:updated', { action: 'created', note });
    }
    return res.status(201).json({ note, messageId: msg.id });
  } catch (err) {
    return next(err);
  }
});

// ── Admin Notes CRUD ──
adminChatRouter.get('/notes', requireAdmin, async (_req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const { rows } = await pool.query(
      `SELECT * FROM admin_notes ORDER BY is_pinned DESC, updated_at DESC, id DESC`
    );
    return res.status(200).json({ notes: rows.map(mapNote) });
  } catch (err) {
    return next(err);
  }
});

adminChatRouter.post('/notes', requireAdmin, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const title = String(req.body?.title || '').trim() || 'Admin Note';
    const content = String(req.body?.content || '').trim();
    if (!content) {
      return res.status(400).json({ error: 'Note content is required.' });
    }
    const category = String(req.body?.category || 'general').trim() || 'general';
    const isPinned = Boolean(req.body?.isPinned);
    const { rows } = await pool.query(
      `INSERT INTO admin_notes (title, content, category, status, is_pinned, created_by)
       VALUES ($1, $2, $3, 'open', $4, $5)
       RETURNING *`,
      [title, content, category, isPinned, req.user.id]
    );
    return res.status(201).json({ note: mapNote(rows[0]) });
  } catch (err) {
    return next(err);
  }
});

adminChatRouter.patch('/notes/:id', requireAdmin, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const noteId = Number(req.params.id);
    if (!Number.isFinite(noteId)) {
      return res.status(400).json({ error: 'Invalid note id.' });
    }
    const { rows: existing } = await pool.query(`SELECT * FROM admin_notes WHERE id = $1 LIMIT 1`, [noteId]);
    if (!existing[0]) {
      return res.status(404).json({ error: 'Note not found.' });
    }
    const cur = existing[0];
    const title = req.body?.title !== undefined ? String(req.body.title).trim() || cur.title : cur.title;
    const content = req.body?.content !== undefined ? String(req.body.content).trim() || cur.content : cur.content;
    const category = req.body?.category !== undefined ? String(req.body.category).trim() || cur.category : cur.category;
    const status = req.body?.status !== undefined ? String(req.body.status).trim() || cur.status : cur.status;
    const isPinned = req.body?.isPinned !== undefined ? Boolean(req.body.isPinned) : cur.is_pinned;

    const { rows } = await pool.query(
      `UPDATE admin_notes
       SET title = $1, content = $2, category = $3, status = $4, is_pinned = $5, updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [title, content, category, status, isPinned, noteId]
    );
    return res.status(200).json({ note: mapNote(rows[0]) });
  } catch (err) {
    return next(err);
  }
});

adminChatRouter.delete('/notes/:id', requireAdmin, async (req, res, next) => {
  try {
    await ensureAdminChatSchema();
    const noteId = Number(req.params.id);
    await pool.query(`DELETE FROM admin_notes WHERE id = $1`, [noteId]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
