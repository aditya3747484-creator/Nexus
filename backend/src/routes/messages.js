import { Router } from 'express';
import { pool } from '../db/pool.js';
import { sendPushToUser } from '../services/webPush.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerPresence } from '../realtime/presence.js';
import {
  isB2Configured,
  buildAttachmentKey,
  uploadAttachmentBuffer,
  downloadAttachmentBuffer,
  deleteAttachmentObject,
  deleteAttachmentObjects
} from '../services/b2Storage.js';

export const messagesRouter = Router();

messagesRouter.use(requireMessagingUser);

const MAX_MESSAGE_LENGTH = 4000;
const POSTGRES_MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB fallback when stored in Postgres
const B2_MAX_MB_RAW = Number.parseInt(String(process.env.MAX_ATTACHMENT_MB || '15'), 10);
const B2_MAX_ATTACHMENT_BYTES = (Number.isFinite(B2_MAX_MB_RAW) && B2_MAX_MB_RAW >= 1 && B2_MAX_MB_RAW <= 100 ? B2_MAX_MB_RAW : 15) * 1024 * 1024;
function getMaxAttachmentBytes() {
  return isB2Configured() ? B2_MAX_ATTACHMENT_BYTES : POSTGRES_MAX_ATTACHMENT_BYTES;
}
const MAX_ATTACHMENTS_PER_MSG = 6;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const BLOCKED_DOCUMENT_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
  'application/x-msdownload',
  'application/x-executable',
  'application/x-sh'
]);

function sanitizeFileName(name) {
  const cleaned = String(name || 'document')
    .replace(/[\r\n"\\/]+/g, '_')
    .trim();
  return (cleaned || 'document').slice(0, 160);
}
const ALLOWED_AUDIO_TYPES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/aac'
]);
function isValidEmojiReaction(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 32 || /\s/.test(trimmed)) return false;
  // Accept any Unicode emoji / pictographic / regional indicator / keycap sequence
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3/u.test(trimmed);
}

async function getPartner(currentUserId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.username, p.display_name, p.avatar_url, p.last_seen_at, p.is_active
     FROM users u
     JOIN users p ON p.id = u.partner_id
     WHERE u.id = $1 AND p.role = 'user'
     LIMIT 1`,
    [currentUserId]
  );
  return rows[0] || null;
}

function formatMessageRow(row) {
  return {
    id: row.id,
    clientMessageId: row.client_message_id || null,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    replyToId: row.reply_to_id,
    replyTo: row.reply_to_id
      ? {
          id: row.reply_to_id,
          senderId: row.reply_sender_id,
          body: row.reply_is_deleted ? '' : row.reply_body,
          isDeleted: Boolean(row.reply_is_deleted)
        }
      : null,
    body: row.is_deleted ? '' : row.body,
    isEdited: Boolean(row.is_edited),
    editedAt: row.edited_at,
    isDeleted: Boolean(row.is_deleted),
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    expiresAt: row.expires_at || null,
    relayReceivedAt: row.relay_received_at || null,
    fedoraSyncedAt: row.fedora_synced_at || row.created_at,
    deliveredAt: row.delivered_at || null,
    readAt: row.read_at || null,
    attachments: row.is_deleted ? [] : row.attachments || [],
    reactions: row.is_deleted ? [] : row.reactions || []
  };
}

const MESSAGE_SELECT_SQL = `
  SELECT
    m.id, m.sender_id, m.recipient_id, m.reply_to_id, m.body,
    m.is_edited, m.edited_at, m.is_deleted, m.deleted_at, m.created_at, m.expires_at,
    m.client_message_id, m.relay_received_at, m.fedora_synced_at,
    r.sender_id AS reply_sender_id, r.body AS reply_body, r.is_deleted AS reply_is_deleted,
    rec.delivered_at, rec.read_at,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', a.id,
        'attachmentType', a.attachment_type,
        'mimeType', a.mime_type,
        'fileName', a.file_name,
        'sizeBytes', a.size_bytes,
        'durationSeconds', a.duration_seconds
      ) ORDER BY a.created_at ASC)
      FROM message_attachments a
      WHERE a.message_id = m.id
    ), '[]'::json) AS attachments,
    COALESCE((
      SELECT json_agg(json_build_object(
        'userId', mr.user_id,
        'emoji', mr.emoji
      ) ORDER BY mr.created_at ASC)
      FROM message_reactions mr
      WHERE mr.message_id = m.id
    ), '[]'::json) AS reactions
  FROM messages m
  LEFT JOIN messages r ON r.id = m.reply_to_id
  LEFT JOIN message_read_receipts rec
    ON rec.message_id = m.id AND rec.user_id = m.recipient_id
`;

messagesRouter.get('/partner', async (req, res, next) => {
  try {
    const partner = await getPartner(req.user.id);
    if (!partner) {
      return res.status(200).json({ partner: null });
    }
    const presence = await getPartnerPresence(partner.id);
    return res.status(200).json({
      partner: {
        id: partner.id,
        username: partner.username,
        displayName: partner.display_name,
        avatarUrl: partner.avatar_url,
        isActive: partner.is_active,
        isOnline: presence.isOnline,
        lastSeenAt: presence.lastSeenAt,
        presenceHidden: presence.hidden,
        availability: presence.availability || null
      }
    });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.get('/search', async (req, res, next) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q || q.length < 2) {
    return res.status(200).json({ results: [] });
  }

  try {
    const partner = await getPartner(req.user.id);
    if (!partner) {
      return res.status(200).json({ results: [] });
    }

    const { rows } = await pool.query(
      `SELECT id, sender_id, body, created_at
       FROM messages
       WHERE is_deleted = FALSE
         AND (expires_at IS NULL OR expires_at > NOW())
         AND body ILIKE $3
         AND created_at > COALESCE(
           (SELECT chat_cleared_at FROM user_settings WHERE user_id = $1),
           '1970-01-01'::timestamptz
         )
         AND (
           (sender_id = $1 AND recipient_id = $2) OR
           (sender_id = $2 AND recipient_id = $1)
         )
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.id, partner.id, `%${q}%`]
    );

    return res.status(200).json({
      results: rows.map((r) => ({
        id: r.id,
        senderId: r.sender_id,
        body: r.body,
        createdAt: r.created_at
      }))
    });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.get('/favourites', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, user_id AS "userId", message_id AS "messageId", text, sender_label AS "senderLabel", created_at AS "createdAt"
       FROM favourite_messages
       ORDER BY created_at DESC
       LIMIT 300`
    );
    return res.status(200).json({ favourites: rows });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.post('/favourites', async (req, res, next) => {
  const messageId = typeof req.body?.messageId === 'string' && req.body.messageId.trim() ? req.body.messageId.trim() : null;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 4000) : '';
  const senderLabel = typeof req.body?.senderLabel === 'string' ? req.body.senderLabel.trim().slice(0, 80) : null;
  if (!text) {
    return res.status(400).json({ error: 'Message text is required.' });
  }
  try {
    if (messageId) {
      const { rows: existing } = await pool.query(
        'SELECT id, user_id AS "userId", message_id AS "messageId", text, sender_label AS "senderLabel", created_at AS "createdAt" FROM favourite_messages WHERE message_id = $1 LIMIT 1',
        [messageId]
      );
      if (existing[0]) {
        return res.status(200).json({ favourite: existing[0], duplicate: true });
      }
    }
    const { rows } = await pool.query(
      `INSERT INTO favourite_messages (user_id, message_id, text, sender_label)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id AS "userId", message_id AS "messageId", text, sender_label AS "senderLabel", created_at AS "createdAt"`,
      [req.user.id, messageId, text, senderLabel]
    );
    return res.status(201).json({ favourite: rows[0] });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.delete('/favourites/:favId', async (req, res, next) => {
  const { favId } = req.params;
  try {
    await pool.query(
      'DELETE FROM favourite_messages WHERE id = $1 OR message_id = $1',
      [favId]
    );
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.get('/links', async (req, res, next) => {
  try {
    const partner = await getPartner(req.user.id);
    if (!partner) {
      return res.status(200).json({ messages: [] });
    }

    const { rows } = await pool.query(
      `SELECT
         m.id,
         m.sender_id AS "senderId",
         m.body,
         m.created_at AS "createdAt"
       FROM messages m
       WHERE m.is_deleted = FALSE
         AND (
           (m.sender_id = $1 AND m.recipient_id = $2) OR
           (m.sender_id = $2 AND m.recipient_id = $1)
         )
         AND (m.expires_at IS NULL OR m.expires_at > NOW())
       AND m.created_at > COALESCE(
           (SELECT chat_cleared_at FROM user_settings WHERE user_id = $1),
           '1970-01-01'::timestamptz
         )
         AND (m.body ~* 'https?://' OR m.body ~* 'www\\.' OR m.body ~* 'youtu\\.be/' OR m.body ~* 'youtube\\.com/')
       ORDER BY m.created_at DESC
       LIMIT 500`,
      [req.user.id, partner.id]
    );

    return res.status(200).json({ messages: rows });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.delete('/attachments/:attachmentId', async (req, res, next) => {
  const { attachmentId } = req.params;
  try {
    const { rows: found } = await pool.query(
      `SELECT a.id, a.message_id AS "messageId", a.storage_provider AS "storageProvider", a.storage_key AS "storageKey", m.sender_id AS "senderId", m.recipient_id AS "recipientId"
       FROM message_attachments a
       JOIN messages m ON m.id = a.message_id
       WHERE a.id = $1
         AND (m.sender_id = $2 OR m.recipient_id = $2)
       LIMIT 1`,
      [attachmentId, req.user.id]
    );

    const item = found[0];
    if (!item) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }

    await pool.query('DELETE FROM message_attachments WHERE id = $1', [attachmentId]);
    if (item.storageProvider === 'b2' && item.storageKey) {
      deleteAttachmentObject(item.storageKey).catch(() => {});
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${item.senderId}`).to(`user:${item.recipientId}`).emit('attachment:deleted', {
        attachmentId: item.id,
        messageId: item.messageId
      });
    }

    return res.status(200).json({ ok: true, id: item.id });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.get('/media', async (req, res, next) => {
  try {
    const partner = await getPartner(req.user.id);
    if (!partner) {
      return res.status(200).json({ photos: [], documents: [] });
    }

    const { rows } = await pool.query(
      `SELECT
         a.id,
         a.message_id AS "messageId",
         a.attachment_type AS "attachmentType",
         a.mime_type AS "mimeType",
         a.file_name AS "fileName",
         a.size_bytes AS "sizeBytes",
         m.sender_id AS "senderId",
         m.created_at AS "createdAt"
       FROM message_attachments a
       JOIN messages m ON m.id = a.message_id
       WHERE m.is_deleted = FALSE
         AND a.attachment_type IN ('image', 'document')
         AND (
           (m.sender_id = $1 AND m.recipient_id = $2) OR
           (m.sender_id = $2 AND m.recipient_id = $1)
         )
         AND m.created_at > COALESCE(
           (SELECT chat_cleared_at FROM user_settings WHERE user_id = $1),
           '1970-01-01'::timestamptz
         )
       ORDER BY m.created_at DESC, a.created_at DESC`,
      [req.user.id, partner.id]
    );

    const photos = rows.filter((r) => r.attachmentType === 'image');
    const documents = rows.filter((r) => r.attachmentType === 'document');
    return res.status(200).json({ photos, documents });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.get('/attachments/:attachmentId', async (req, res, next) => {
  const { attachmentId } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT a.attachment_type, a.mime_type, a.file_name, a.data, a.size_bytes, a.storage_provider, a.storage_key
       FROM message_attachments a
       JOIN messages m ON m.id = a.message_id
       WHERE a.id = $1
         AND m.is_deleted = FALSE
         AND (m.sender_id = $2 OR m.recipient_id = $2)
       LIMIT 1`,
      [attachmentId, req.user.id]
    );

    const file = rows[0];
    if (!file) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }

    let fileBuffer = file.data;
    if (file.storage_provider === 'b2' && file.storage_key) {
      fileBuffer = await downloadAttachmentBuffer(file.storage_key);
      if (!fileBuffer) {
        return res.status(404).json({ error: 'Attachment file not found in cloud storage.' });
      }
    }
    if (!fileBuffer) {
      return res.status(404).json({ error: 'Attachment data is missing.' });
    }

    const safeName = sanitizeFileName(file.file_name || 'attachment');
    const forceDownload = req.query.download === '1' || (file.attachment_type === 'document' && file.mime_type !== 'application/pdf');
    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Length', fileBuffer.length);
    res.setHeader('Content-Disposition', `${forceDownload ? 'attachment' : 'inline'}; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(fileBuffer);
  } catch (err) {
    return next(err);
  }
});

messagesRouter.get('/', async (req, res, next) => {
  const limitRaw = Number.parseInt(String(req.query.limit || '40'), 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 40;
  const before = typeof req.query.before === 'string' && req.query.before ? req.query.before : null;

  try {
    const partner = await getPartner(req.user.id);
    if (!partner) {
      return res.status(200).json({ messages: [], hasMore: false, nextCursor: null });
    }

    const params = [req.user.id, partner.id, limit + 1];
    let beforeClause = '';
    if (before) {
      params.push(before);
      beforeClause = `AND m.created_at < $4`;
    }

    const { rows } = await pool.query(
      `${MESSAGE_SELECT_SQL}
       WHERE (
         (m.sender_id = $1 AND m.recipient_id = $2) OR
         (m.sender_id = $2 AND m.recipient_id = $1)
       )
       AND m.created_at > COALESCE(
         (SELECT chat_cleared_at FROM user_settings WHERE user_id = $1),
         '1970-01-01'::timestamptz
       )
       ${beforeClause}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $3`,
      params
    );

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const chronological = sliced.reverse().map(formatMessageRow);
    const nextCursor = hasMore && chronological.length > 0 ? chronological[0].createdAt : null;

    return res.status(200).json({
      messages: chronological,
      hasMore,
      nextCursor
    });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.post('/clear', async (req, res, next) => {
  try {
    await pool.query(
      `INSERT INTO user_settings (user_id, chat_cleared_at, updated_at)
       VALUES ($1, NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         chat_cleared_at = NOW(),
         updated_at = NOW()`,
      [req.user.id]
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('chat:cleared', { userId: req.user.id });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});


messagesRouter.get('/scheduled', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, sender_id AS "senderId", recipient_id AS "recipientId",
              reply_to_id AS "replyToId", body, scheduled_for AS "scheduledFor",
              status, created_at AS "createdAt"
       FROM scheduled_messages
       WHERE sender_id = $1 AND status = 'pending'
       ORDER BY scheduled_for ASC`,
      [req.user.id]
    );
    return res.status(200).json({ scheduled: rows });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.post('/schedule', async (req, res, next) => {
  const rawBody = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  const replyToId = req.body?.replyToId || null;
  const scheduledForRaw = req.body?.scheduledFor;

  if (!rawBody) {
    return res.status(400).json({ error: 'Scheduled message cannot be empty.' });
  }
  if (rawBody.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.` });
  }

  const scheduledDate = new Date(scheduledForRaw);
  if (Number.isNaN(scheduledDate.getTime())) {
    return res.status(400).json({ error: 'Invalid schedule date and time.' });
  }

  const diffMs = scheduledDate.getTime() - Date.now();
  if (diffMs < 15_000) {
    return res.status(400).json({ error: 'Schedule time must be at least 15 seconds in the future.' });
  }
  if (diffMs > 365 * 24 * 60 * 60 * 1000) {
    return res.status(400).json({ error: 'Cannot schedule a message more than 1 year ahead.' });
  }

  try {
    const partner = await getPartner(req.user.id);
    if (!partner) {
      return res.status(400).json({ error: 'No chat partner exists yet.' });
    }

    if (replyToId) {
      const { rows: replyRows } = await pool.query(
        `SELECT id FROM messages
         WHERE id = $1 AND (sender_id = $2 OR recipient_id = $2)`,
        [replyToId, req.user.id]
      );
      if (replyRows.length === 0) {
        return res.status(404).json({ error: 'Replied message not found.' });
      }
    }

    const { rows } = await pool.query(
      `INSERT INTO scheduled_messages (sender_id, recipient_id, reply_to_id, body, scheduled_for)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, sender_id AS "senderId", recipient_id AS "recipientId",
                 reply_to_id AS "replyToId", body, scheduled_for AS "scheduledFor",
                 status, created_at AS "createdAt"`,
      [req.user.id, partner.id, replyToId, rawBody, scheduledDate.toISOString()]
    );

    return res.status(201).json({ scheduled: rows[0] });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.delete('/scheduled/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      `UPDATE scheduled_messages
       SET status = 'cancelled'
       WHERE id = $1 AND sender_id = $2 AND status = 'pending'`,
      [req.params.id, req.user.id]
    );
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Scheduled message not found.' });
    }
    return res.status(200).json({ ok: true, id: req.params.id });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.post('/', async (req, res, next) => {
  const rawBody = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  const replyToId = typeof req.body?.replyToId === 'string' && req.body.replyToId ? req.body.replyToId : null;

  const rawAttachments = Array.isArray(req.body?.attachments)
    ? req.body.attachments
    : req.body?.attachment
    ? [req.body.attachment]
    : [];

  if (!rawBody && rawAttachments.length === 0) {
    return res.status(400).json({ error: 'Message cannot be empty.' });
  }
  if (rawBody.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `Message exceeds ${MAX_MESSAGE_LENGTH} characters.` });
  }
  if (rawAttachments.length > MAX_ATTACHMENTS_PER_MSG) {
    return res.status(400).json({ error: `You can send up to ${MAX_ATTACHMENTS_PER_MSG} attachments at once.` });
  }

  const parsedAttachments = [];
  for (const attachment of rawAttachments) {
    const type = attachment?.attachmentType;
    const baseMime = String(attachment?.mimeType || '').split(';')[0].trim().toLowerCase();
    const dataBase64 = typeof attachment?.dataBase64 === 'string' ? attachment.dataBase64 : '';
    const durationSeconds = Number.isFinite(Number(attachment?.durationSeconds))
      ? Math.max(0, Math.min(600, Math.round(Number(attachment.durationSeconds))))
      : null;

    const normalizedMime = baseMime || 'application/octet-stream';
    if (type === 'image' && !ALLOWED_IMAGE_TYPES.has(normalizedMime)) {
      return res.status(400).json({ error: 'Unsupported image format. Use JPEG, PNG, WebP, or GIF.' });
    }
    if (type === 'audio' && !ALLOWED_AUDIO_TYPES.has(normalizedMime)) {
      return res.status(400).json({ error: 'Unsupported audio format.' });
    }
    if (type === 'document' && BLOCKED_DOCUMENT_TYPES.has(normalizedMime)) {
      return res.status(400).json({ error: 'This file type is blocked for security.' });
    }
    if (type !== 'image' && type !== 'audio' && type !== 'document') {
      return res.status(400).json({ error: 'Invalid attachment type.' });
    }

    const buffer = Buffer.from(dataBase64, 'base64');
    const maxBytes = getMaxAttachmentBytes();
    if (!buffer.length || buffer.length > maxBytes) {
      return res.status(400).json({ error: `Each attachment must be under ${Math.round(maxBytes / (1024 * 1024))} MB.` });
    }

    const fileName = attachment?.fileName ? sanitizeFileName(attachment.fileName) : null;

    parsedAttachments.push({
      type,
      mimeType: normalizedMime,
      fileName,
      buffer,
      sizeBytes: buffer.length,
      durationSeconds
    });
  }

  const client = await pool.connect();
  try {
    const partner = await getPartner(req.user.id);
    if (!partner || !partner.is_active) {
      client.release();
      return res.status(409).json({ error: 'No active conversation partner is available.' });
    }

    if (replyToId) {
      const { rows: replyCheck } = await client.query(
        `SELECT id FROM messages
         WHERE id = $1 AND (
           (sender_id = $2 AND recipient_id = $3) OR
           (sender_id = $3 AND recipient_id = $2)
         )`,
        [replyToId, req.user.id, partner.id]
      );
      if (!replyCheck[0]) {
        client.release();
        return res.status(400).json({ error: 'Referenced reply message was not found.' });
      }
    }

    await client.query('BEGIN');

    const clientMessageId =
      typeof req.body?.clientMessageId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.body.clientMessageId)
        ? req.body.clientMessageId
        : null;
    const senderDeviceId = typeof req.body?.senderDeviceId === 'string' ? req.body.senderDeviceId.slice(0, 128) : null;
    const clientSeq = Number.isFinite(Number(req.body?.clientSequenceNumber)) ? Number(req.body.clientSequenceNumber) : null;

    if (clientMessageId) {
      const { rows: existingMsg } = await client.query(
        'SELECT id FROM messages WHERE client_message_id = $1 LIMIT 1',
        [clientMessageId]
      );
      if (existingMsg[0]) {
        await client.query('ROLLBACK');
        const { rows: fullExisting } = await pool.query(`${MESSAGE_SELECT_SQL} WHERE m.id = $1`, [existingMsg[0].id]);
        return res.status(200).json({ message: formatMessageRow(fullExisting[0]), duplicate: true });
      }
    }

    const ALLOWED_TTL = new Set([30, 300, 3600, 86400, 604800]);
    const rawTtl = Number.parseInt(String(req.body?.disappearAfterSeconds || ''), 10);
    const expiresAt = ALLOWED_TTL.has(rawTtl) ? new Date(Date.now() + rawTtl * 1000).toISOString() : null;

    const { rows: inserted } = await client.query(
      `INSERT INTO messages (sender_id, recipient_id, reply_to_id, body, client_message_id, sender_device_id, client_sequence_number, fedora_synced_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8)
       RETURNING id`,
      [req.user.id, partner.id, replyToId, rawBody, clientMessageId, senderDeviceId, clientSeq, expiresAt]
    );
    const messageId = inserted[0].id;

    const uploadedB2Keys = [];
    try {
      for (const att of parsedAttachments) {
        let storageProvider = 'postgres';
        let storageKey = null;
        let dataCol = att.buffer;

        if (isB2Configured()) {
          const candidateKey = buildAttachmentKey({ messageId, fileName: att.fileName || att.type });
          try {
            await uploadAttachmentBuffer({ key: candidateKey, buffer: att.buffer, contentType: att.mimeType });
            storageProvider = 'b2';
            storageKey = candidateKey;
            dataCol = null;
            uploadedB2Keys.push(candidateKey);
          } catch (uploadErr) {
            if (att.sizeBytes > POSTGRES_MAX_ATTACHMENT_BYTES) {
              throw new Error(`Cloud upload failed for "${att.fileName || 'file'}" (>5 MB fallback limit).`);
            }
            console.warn('[b2] Upload failed, falling back to Postgres:', uploadErr?.message || uploadErr);
          }
        }

        await client.query(
          `INSERT INTO message_attachments (message_id, attachment_type, mime_type, file_name, size_bytes, duration_seconds, data, storage_provider, storage_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [messageId, att.type, att.mimeType, att.fileName, att.sizeBytes, att.durationSeconds, dataCol, storageProvider, storageKey]
        );
      }
    } catch (attErr) {
      await client.query('ROLLBACK');
      if (uploadedB2Keys.length) {
        deleteAttachmentObjects(uploadedB2Keys).catch(() => {});
      }
      throw attErr;
    }

    await client.query(
      `INSERT INTO message_read_receipts (message_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [messageId, partner.id]
    );

    await client.query('COMMIT');

    const { rows: fullRows } = await pool.query(`${MESSAGE_SELECT_SQL} WHERE m.id = $1`, [messageId]);
    const message = formatMessageRow(fullRows[0]);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).to(`user:${partner.id}`).emit('message:new', message);
    }
    sendPushToUser(partner.id, {
      title: 'New Message • Nexus',
      body: 'You have a new message',
      tag: 'nexus-chat-msg',
      url: '/'
    }).catch(() => {});

    return res.status(201).json({ message });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

messagesRouter.post('/read', async (req, res, next) => {
  try {
    const { rows: prefRows } = await pool.query(
      'SELECT COALESCE(share_read_receipts, TRUE) AS share_read_receipts FROM user_settings WHERE user_id = $1',
      [req.user.id]
    );
    const shareReadReceipts = prefRows[0]?.share_read_receipts ?? true;
    if (!shareReadReceipts) {
      return res.status(200).json({ updatedIds: [], readAt: null });
    }

    const partner = await getPartner(req.user.id);
    if (!partner) {
      return res.status(200).json({ updatedIds: [], readAt: null });
    }

    const { rows } = await pool.query(
      `UPDATE message_read_receipts rec
       SET read_at = NOW()
       FROM messages m
       WHERE rec.message_id = m.id
         AND rec.user_id = $1
         AND m.sender_id = $2
         AND rec.read_at IS NULL
       RETURNING rec.message_id, rec.read_at`,
      [req.user.id, partner.id]
    );

    if (rows.length > 0) {
      const updatedIds = rows.map((r) => r.message_id);
      const readAt = rows[0].read_at;
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${partner.id}`).emit('messages:read', {
          readerId: req.user.id,
          messageIds: updatedIds,
          readAt
        });
      }
      return res.status(200).json({ updatedIds, readAt });
    }

    return res.status(200).json({ updatedIds: [], readAt: null });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.post('/:id/reaction', async (req, res, next) => {
  const messageId = req.params.id;
  const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';

  if (!isValidEmojiReaction(emoji)) {
    return res.status(400).json({ error: 'Invalid reaction emoji.' });
  }

  try {
    const { rows: msgRows } = await pool.query(
      `SELECT id, sender_id, recipient_id FROM messages
       WHERE id = $1 AND is_deleted = FALSE AND (sender_id = $2 OR recipient_id = $2)`,
      [messageId, req.user.id]
    );
    const msg = msgRows[0];
    if (!msg) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    const { rows: existing } = await pool.query(
      'SELECT emoji FROM message_reactions WHERE message_id = $1 AND user_id = $2',
      [messageId, req.user.id]
    );

    if (existing[0]?.emoji === emoji) {
      await pool.query('DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2', [
        messageId,
        req.user.id
      ]);
    } else {
      await pool.query(
        `INSERT INTO message_reactions (message_id, user_id, emoji)
         VALUES ($1, $2, $3)
         ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = NOW()`,
        [messageId, req.user.id, emoji]
      );
    }

    const { rows: allReactions } = await pool.query(
      `SELECT user_id AS "userId", emoji FROM message_reactions WHERE message_id = $1 ORDER BY created_at ASC`,
      [messageId]
    );

    const payload = { messageId, reactions: allReactions };
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${msg.sender_id}`).to(`user:${msg.recipient_id}`).emit('message:reaction', payload);
    }

    return res.status(200).json(payload);
  } catch (err) {
    return next(err);
  }
});

messagesRouter.patch('/:id', async (req, res, next) => {
  const messageId = req.params.id;
  const rawBody = typeof req.body?.body === 'string' ? req.body.body.trim() : '';

  if (!rawBody) {
    return res.status(400).json({ error: 'Edited message cannot be empty.' });
  }
  if (rawBody.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `Message exceeds ${MAX_MESSAGE_LENGTH} characters.` });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE messages
       SET body = $1, is_edited = TRUE, edited_at = NOW()
       WHERE id = $2 AND sender_id = $3 AND is_deleted = FALSE
       RETURNING id, sender_id, recipient_id, body, is_edited, edited_at`,
      [rawBody, messageId, req.user.id]
    );

    const updated = rows[0];
    if (!updated) {
      return res.status(404).json({ error: 'Message not found or cannot be edited.' });
    }

    const payload = {
      id: updated.id,
      body: updated.body,
      isEdited: true,
      editedAt: updated.edited_at
    };

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${updated.sender_id}`).to(`user:${updated.recipient_id}`).emit('message:updated', payload);
    }

    return res.status(200).json({ message: payload });
  } catch (err) {
    return next(err);
  }
});

messagesRouter.delete('/:id', async (req, res, next) => {
  const messageId = req.params.id;

  try {
    const { rows } = await pool.query(
      `UPDATE messages
       SET is_deleted = TRUE, deleted_at = NOW(), body = ''
       WHERE id = $1 AND sender_id = $2 AND is_deleted = FALSE
       RETURNING id, sender_id, recipient_id, deleted_at`,
      [messageId, req.user.id]
    );

    const deleted = rows[0];
    if (!deleted) {
      return res.status(404).json({ error: 'Message not found or already deleted.' });
    }

    const { rows: removedAtts } = await pool.query(
      'DELETE FROM message_attachments WHERE message_id = $1 RETURNING storage_provider, storage_key',
      [messageId]
    );
    const b2KeysToRemove = removedAtts
      .filter((r) => r.storage_provider === 'b2' && r.storage_key)
      .map((r) => r.storage_key);
    if (b2KeysToRemove.length) {
      deleteAttachmentObjects(b2KeysToRemove).catch(() => {});
    }

    const payload = {
      id: deleted.id,
      isDeleted: true,
      deletedAt: deleted.deleted_at
    };

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${deleted.sender_id}`).to(`user:${deleted.recipient_id}`).emit('message:deleted', payload);
    }

    return res.status(200).json({ message: payload });
  } catch (err) {
    return next(err);
  }
});


export async function processDueScheduledMessages(io) {
  const client = await pool.connect();
  const dispatched = [];
  try {
    await client.query('BEGIN');
    const { rows: dueRows } = await client.query(
      `SELECT id, sender_id, recipient_id, reply_to_id, body
       FROM scheduled_messages
       WHERE status = 'pending' AND scheduled_for <= NOW()
       ORDER BY scheduled_for ASC
       LIMIT 20
       FOR UPDATE SKIP LOCKED`
    );

    for (const item of dueRows) {
      const { rows: inserted } = await client.query(
        `INSERT INTO messages (sender_id, recipient_id, reply_to_id, body)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [item.sender_id, item.recipient_id, item.reply_to_id, item.body]
      );
      const messageId = inserted[0].id;

      await client.query(
        `INSERT INTO message_read_receipts (message_id, user_id, delivered_at)
         VALUES ($1, $2, NOW())`,
        [messageId, item.recipient_id]
      );

      await client.query(
        `UPDATE scheduled_messages
         SET status = 'sent', sent_at = NOW()
         WHERE id = $1`,
        [item.id]
      );

      dispatched.push({
        scheduledId: item.id,
        messageId,
        senderId: item.sender_id,
        recipientId: item.recipient_id
      });
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error processing scheduled messages:', err.message);
    return;
  } finally {
    client.release();
  }

  for (const d of dispatched) {
    try {
      const { rows: fullRows } = await pool.query(
        `${MESSAGE_SELECT_SQL} WHERE m.id = $1`,
        [d.messageId]
      );
      if (fullRows[0]) {
        const formatted = formatMessageRow(fullRows[0]);
        if (io) {
          io.to(`user:${d.senderId}`).to(`user:${d.recipientId}`).emit('message:new', formatted);
        }
        sendPushToUser(d.recipientId, {
          title: 'New Message • Nexus',
          body: 'You have a new message',
          tag: 'nexus-chat-msg',
          url: '/'
        }).catch(() => {});
      }
      if (fullRows[0] && io) {
        io.to(`user:${d.senderId}`).emit('message:scheduled_sent', {
          scheduledId: d.scheduledId,
          messageId: d.messageId
        });
      }
    } catch (err) {
      console.error('Error emitting scheduled message:', err.message);
    }
  }
}

messagesRouter.post('/sync-batch', async (req, res, next) => {
  const items = Array.isArray(req.body?.messages) ? req.body.messages.slice(0, 100) : [];
  if (items.length === 0) {
    return res.status(200).json({ syncedIds: [] });
  }

  const syncedIds = [];
  const io = req.app.get('io');

  for (const item of items) {
    const clientMsgId = String(item?.clientMessageId || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientMsgId)) {
      continue;
    }
    const senderId = String(item.senderId || '');
    const recipientId = String(item.recipientId || '');
    if (senderId !== req.user.id && recipientId !== req.user.id) {
      continue;
    }
    const body = typeof item.body === 'string' ? item.body : '';
    if (!body || body.length > MAX_MESSAGE_LENGTH) continue;

    try {
      const { rows } = await pool.query(
        `INSERT INTO messages (
           sender_id, recipient_id, body, client_message_id,
           sender_device_id, client_sequence_number, relay_received_at, fedora_synced_at, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), COALESCE($8::timestamptz, NOW()))
         ON CONFLICT (client_message_id) WHERE client_message_id IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          senderId,
          recipientId,
          body,
          clientMsgId,
          item.senderDeviceId || null,
          Number.isFinite(Number(item.clientSequenceNumber)) ? Number(item.clientSequenceNumber) : 0,
          item.relayReceivedAt || null,
          item.createdAt || null
        ]
      );
      if (rows[0] && io) {
        const { rows: fullRows } = await pool.query(`${MESSAGE_SELECT_SQL} WHERE m.id = $1`, [rows[0].id]);
        if (fullRows[0]) {
          io.to(`user:${senderId}`).to(`user:${recipientId}`).emit('message:new', formatMessageRow(fullRows[0]));
        }
      }
      syncedIds.push(clientMsgId);
    } catch {
      // Skip invalid individual item without failing batch
    }
  }

  return res.status(200).json({ syncedIds });
});

export async function purgeExpiredMessages(io) {
  try {
    const { rows } = await pool.query(
      `UPDATE messages
       SET is_deleted = TRUE, deleted_at = NOW(), body = ''
       WHERE is_deleted = FALSE
         AND expires_at IS NOT NULL
         AND expires_at <= NOW()
       RETURNING id, sender_id, recipient_id`
    );
    if (!rows.length) return 0;
    const ids = rows.map((r) => r.id);
    const { rows: expiredAtts } = await pool.query(
      'DELETE FROM message_attachments WHERE message_id = ANY($1::uuid[]) RETURNING storage_provider, storage_key',
      [ids]
    ).catch(() => ({ rows: [] }));
    const expiredB2Keys = (expiredAtts || [])
      .filter((r) => r.storage_provider === 'b2' && r.storage_key)
      .map((r) => r.storage_key);
    if (expiredB2Keys.length) {
      deleteAttachmentObjects(expiredB2Keys).catch(() => {});
    }
    if (io) {
      for (const r of rows) {
        const payload = { id: r.id, isDeleted: true, expired: true };
        io.to(`user:${r.sender_id}`).to(`user:${r.recipient_id}`).emit('message:deleted', payload);
      }
    }
    return rows.length;
  } catch {
    return 0;
  }
}
