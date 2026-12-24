import { Router } from 'express';
import { pool } from '../db/pool.js';
import { getPairUserIds } from '../utils/partner.js';
import { requireAuth, requireAdmin } from '../middleware/session.js';
import {
  isB2Configured,
  getB2PublicConfig,
  probeB2Availability,
  buildScopedKey,
  uploadAttachmentBuffer,
  downloadAttachmentBuffer,
  deleteAttachmentObject
} from '../services/b2Storage.js';

export const cloudFilesRouter = Router();
export const b2AdminRouter = Router();

cloudFilesRouter.use(requireAuth);
b2AdminRouter.use(requireAdmin);

const FREE_TIER_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB Backblaze B2 free tier
const MAX_UPLOAD_MB_RAW = Number.parseInt(String(process.env.MAX_ATTACHMENT_MB || '15'), 10);
const MAX_UPLOAD_BYTES = (Number.isFinite(MAX_UPLOAD_MB_RAW) && MAX_UPLOAD_MB_RAW >= 1 && MAX_UPLOAD_MB_RAW <= 100 ? MAX_UPLOAD_MB_RAW : 15) * 1024 * 1024;

const BLOCKED_MIME_TYPES = new Set([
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
  return String(name || 'file')
    .replace(/[\r\n"\\/]+/g, '_')
    .replace(/[^\x20-\x7E]+/g, '_')
    .trim()
    .slice(0, 140) || 'file';
}

function classifyCategory(mimeType, fileName) {
  const mime = String(mimeType || '').toLowerCase();
  const ext = String(fileName || '').toLowerCase().split('.').pop() || '';
  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'avif'].includes(ext)) return 'image';
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', 'avi', '3gp'].includes(ext)) return 'video';
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext)) return 'audio';
  return 'document';
}

// GET /api/cloud-files — Account-wise standalone cloud files for current user
cloudFilesRouter.get('/', async (req, res, next) => {
  try {
    const category = String(req.query.category || 'all').toLowerCase();
    const search = String(req.query.q || '').trim().toLowerCase();
    const includePartner = req.query.shared === '1' || req.query.shared === 'true';

    const allowedOwners = includePartner ? await getPairUserIds(req.user.id) : [req.user.id];
    const params = [allowedOwners];
    const where = ['owner_id = ANY($1::uuid[])'];

    if (category === 'media') {
      where.push(`(category IN ('image', 'video') OR LOWER(mime_type) = 'application/pdf' OR LOWER(file_name) LIKE '%.pdf')`);
    } else if (category && category !== 'all' && ['image', 'video', 'audio', 'document'].includes(category)) {
      params.push(category);
      where.push(`category = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      where.push(`(LOWER(file_name) LIKE $${params.length} OR LOWER(COALESCE(notes, '')) LIKE $${params.length})`);
    }

    const [{ rows: files }, { rows: userStatsRows }, { rows: totalB2Rows }] = await Promise.all([
      pool.query(
        `SELECT id, owner_id AS "ownerId", file_name AS "fileName", mime_type AS "mimeType", category,
                size_bytes::bigint AS "sizeBytes", storage_provider AS "storageProvider",
                notes, created_at AS "createdAt"
         FROM cloud_files
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT 500`,
        params
      ),
      pool.query(
        `SELECT COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::bigint AS bytes
         FROM cloud_files
         WHERE owner_id = $1`,
        [req.user.id]
      ),
      pool.query(
        `SELECT
           (SELECT COALESCE(SUM(size_bytes), 0)::bigint FROM cloud_files WHERE storage_provider = 'b2') +
           (SELECT COALESCE(SUM(size_bytes), 0)::bigint FROM message_attachments WHERE storage_provider = 'b2')
           AS total_b2_bytes`
      )
    ]);

    const userStats = userStatsRows[0] || { count: 0, bytes: 0 };
    const totalB2Bytes = Number(totalB2Rows[0]?.total_b2_bytes || 0);

    return res.status(200).json({
      configured: isB2Configured(),
      maxUploadBytes: MAX_UPLOAD_BYTES,
      files: files.map((f) => ({
        ...f,
        isMine: f.ownerId === req.user.id,
        sizeBytes: Number(f.sizeBytes || 0),
        downloadUrl: `/api/cloud-files/${f.id}/download`
      })),
      stats: {
        myFileCount: Number(userStats.count || 0),
        myBytes: Number(userStats.bytes || 0),
        totalB2Bytes,
        freeTierBytes: FREE_TIER_BYTES
      }
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/cloud-files/chat-attachments — Chat attachments for the logged-in user
cloudFilesRouter.get('/chat-attachments', async (req, res, next) => {
  try {
    const category = String(req.query.category || 'all').toLowerCase();
    const search = String(req.query.q || '').trim().toLowerCase();

    const params = [req.user.id];
    const where = ['m.is_deleted = FALSE', '(m.sender_id = $1 OR m.recipient_id = $1)'];

    if (search) {
      params.push(`%${search}%`);
      where.push(`LOWER(COALESCE(a.file_name, '')) LIKE $${params.length}`);
    }

    const { rows } = await pool.query(
      `SELECT a.id, a.message_id AS "messageId", a.attachment_type AS "attachmentType",
              a.mime_type AS "mimeType", a.file_name AS "fileName",
              a.size_bytes::bigint AS "sizeBytes",
              COALESCE(a.storage_provider, 'postgres') AS "storageProvider",
              a.created_at AS "createdAt",
              CASE WHEN m.sender_id = $1 THEN 'sent' ELSE 'received' END AS direction,
              u.display_name AS "senderName"
       FROM message_attachments a
       JOIN messages m ON m.id = a.message_id
       JOIN users u ON u.id = m.sender_id
       WHERE ${where.join(' AND ')}
       ORDER BY a.created_at DESC
       LIMIT 300`,
      params
    );

    const normalized = rows
      .map((r) => {
        const cat = r.attachmentType === 'image'
          ? 'image'
          : r.attachmentType === 'audio'
          ? 'audio'
          : classifyCategory(r.mimeType, r.fileName);
        return {
          ...r,
          category: cat,
          fileName: r.fileName || `${r.attachmentType}-file`,
          sizeBytes: Number(r.sizeBytes || 0),
          downloadUrl: `/api/messages/attachments/${r.id}`
        };
      })
      .filter((r) => category === 'all' || r.category === category);

    return res.status(200).json({ attachments: normalized });
  } catch (err) {
    return next(err);
  }
});

// POST /api/cloud-files — Upload a standalone file to Backblaze B2
cloudFilesRouter.post('/', async (req, res, next) => {
  try {
    if (!isB2Configured()) {
      return res.status(503).json({ error: 'Backblaze B2 is not configured on this server.' });
    }

    const rawFileName = req.body?.fileName;
    const rawMime = String(req.body?.mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : null;

    if (!dataBase64) {
      return res.status(400).json({ error: 'No file data received.' });
    }
    if (BLOCKED_MIME_TYPES.has(rawMime)) {
      return res.status(400).json({ error: 'This file type is blocked for security.' });
    }

    const buffer = Buffer.from(dataBase64, 'base64');
    if (!buffer.length) {
      return res.status(400).json({ error: 'Uploaded file is empty.' });
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(400).json({ error: `File must be under ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.` });
    }

    const safeName = sanitizeFileName(rawFileName);
    const category = classifyCategory(rawMime, safeName);
    const storageKey = buildScopedKey({ prefix: `cloud/${req.user.id}`, fileName: safeName });

    await uploadAttachmentBuffer({
      key: storageKey,
      buffer,
      contentType: rawMime || 'application/octet-stream'
    });

    try {
      const { rows } = await pool.query(
        `INSERT INTO cloud_files (owner_id, file_name, mime_type, category, size_bytes, storage_provider, storage_key, notes)
         VALUES ($1, $2, $3, $4, $5, 'b2', $6, $7)
         RETURNING id, file_name AS "fileName", mime_type AS "mimeType", category,
                   size_bytes::bigint AS "sizeBytes", storage_provider AS "storageProvider",
                   notes, created_at AS "createdAt"`,
        [req.user.id, safeName, rawMime || 'application/octet-stream', category, buffer.length, storageKey, notes]
      );
      const created = rows[0];
      return res.status(201).json({
        file: {
          ...created,
          sizeBytes: Number(created.sizeBytes || 0),
          downloadUrl: `/api/cloud-files/${created.id}/download`
        }
      });
    } catch (dbErr) {
      deleteAttachmentObject(storageKey).catch(() => {});
      throw dbErr;
    }
  } catch (err) {
    return next(err);
  }
});

// GET /api/cloud-files/:id/download — Download file owned by current user
cloudFilesRouter.get('/:id/download', async (req, res, next) => {
  try {
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `SELECT id, owner_id, file_name, mime_type, category, size_bytes, storage_key
       FROM cloud_files
       WHERE id = $1 AND (owner_id = $2 OR ((category IN ('image', 'video') OR LOWER(mime_type) = 'application/pdf' OR LOWER(file_name) LIKE '%.pdf') AND owner_id = ANY($3::uuid[])))
       LIMIT 1`,
      [req.params.id, req.user.id, pairIds]
    );
    const file = rows[0];
    if (!file) {
      return res.status(404).json({ error: 'File not found.' });
    }

    const buffer = await downloadAttachmentBuffer(file.storage_key);
    if (!buffer) {
      return res.status(404).json({ error: 'File was not found in Backblaze B2.' });
    }

    const safeName = sanitizeFileName(file.file_name);
    const forceDownload = req.query.download === '1' || (file.category === 'document' && file.mime_type !== 'application/pdf');
    const totalLength = buffer.length;
    const rangeHeader = req.headers.range;

    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${forceDownload ? 'attachment' : 'inline'}; filename="${safeName}"`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (!forceDownload && rangeHeader && typeof rangeHeader === 'string') {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), totalLength - 1) : totalLength - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < totalLength) {
          const chunk = buffer.subarray(start, end + 1);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalLength}`);
          res.setHeader('Content-Length', chunk.length);
          return res.status(206).send(chunk);
        }
        res.setHeader('Content-Range', `bytes */${totalLength}`);
        return res.status(416).end();
      }
    }

    res.setHeader('Content-Length', totalLength);
    return res.status(200).send(buffer);
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/cloud-files/:id — Update notes / folder tag for a file (shared for gallery images/videos)
cloudFilesRouter.patch('/:id', async (req, res, next) => {
  try {
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : '';
    const pairIds = await getPairUserIds(req.user.id);
    const { rows } = await pool.query(
      `UPDATE cloud_files
       SET notes = $1
       WHERE id = $2 AND (owner_id = $3 OR ((category IN ('image', 'video') OR LOWER(mime_type) = 'application/pdf' OR LOWER(file_name) LIKE '%.pdf') AND owner_id = ANY($4::uuid[])))
       RETURNING id, owner_id AS "ownerId", file_name AS "fileName", mime_type AS "mimeType", category,
                 size_bytes::bigint AS "sizeBytes", storage_provider AS "storageProvider",
                 notes, created_at AS "createdAt"`,
      [notes || null, req.params.id, req.user.id, pairIds]
    );
    const updated = rows[0];
    if (!updated) {
      return res.status(404).json({ error: 'File not found or not allowed.' });
    }
    return res.status(200).json({
      file: {
        ...updated,
        sizeBytes: Number(updated.sizeBytes || 0),
        isMine: updated.ownerId === req.user.id,
        downloadUrl: `/api/cloud-files/${updated.id}/download`
      }
    });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/cloud-files/:id — Delete file owned by current user (DB + B2)
cloudFilesRouter.delete('/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `DELETE FROM cloud_files
       WHERE id = $1 AND owner_id = $2
       RETURNING id, storage_key`,
      [req.params.id, req.user.id]
    );
    const removed = rows[0];
    if (!removed) {
      return res.status(404).json({ error: 'File not found.' });
    }
    if (removed.storage_key) {
      deleteAttachmentObject(removed.storage_key).catch(() => {});
    }
    return res.status(200).json({ ok: true, id: removed.id });
  } catch (err) {
    return next(err);
  }
});

// ==========================================
// ADMIN B2 MANAGER ROUTES (/api/admin/b2)
// ==========================================

b2AdminRouter.get('/status', async (req, res, next) => {
  try {
    const [probe, totalsRes, perAccountRes, recentCloudRes, recentChatRes] = await Promise.all([
      probeB2Availability(),
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM cloud_files WHERE storage_provider = 'b2') AS cloud_count,
          (SELECT COALESCE(SUM(size_bytes), 0)::bigint FROM cloud_files WHERE storage_provider = 'b2') AS cloud_bytes,
          (SELECT COUNT(*)::int FROM message_attachments WHERE storage_provider = 'b2') AS chat_b2_count,
          (SELECT COALESCE(SUM(size_bytes), 0)::bigint FROM message_attachments WHERE storage_provider = 'b2') AS chat_b2_bytes,
          (SELECT COUNT(*)::int FROM message_attachments WHERE COALESCE(storage_provider, 'postgres') <> 'b2') AS chat_pg_count,
          (SELECT COALESCE(SUM(size_bytes), 0)::bigint FROM message_attachments WHERE COALESCE(storage_provider, 'postgres') <> 'b2') AS chat_pg_bytes
      `),
      pool.query(`
        SELECT
          u.id AS "userId",
          u.username,
          u.display_name AS "displayName",
          u.role,
          COALESCE(cf.cloud_count, 0)::int AS "cloudCount",
          COALESCE(cf.cloud_bytes, 0)::bigint AS "cloudBytes",
          COALESCE(ma.chat_b2_count, 0)::int AS "chatB2Count",
          COALESCE(ma.chat_b2_bytes, 0)::bigint AS "chatB2Bytes",
          COALESCE(ma.chat_pg_count, 0)::int AS "chatPgCount",
          COALESCE(ma.chat_pg_bytes, 0)::bigint AS "chatPgBytes"
        FROM users u
        LEFT JOIN (
          SELECT owner_id, COUNT(*) AS cloud_count, SUM(size_bytes) AS cloud_bytes
          FROM cloud_files
          GROUP BY owner_id
        ) cf ON cf.owner_id = u.id
        LEFT JOIN (
          SELECT m.sender_id AS user_id,
                 COUNT(*) FILTER (WHERE a.storage_provider = 'b2') AS chat_b2_count,
                 COALESCE(SUM(a.size_bytes) FILTER (WHERE a.storage_provider = 'b2'), 0) AS chat_b2_bytes,
                 COUNT(*) FILTER (WHERE COALESCE(a.storage_provider, 'postgres') <> 'b2') AS chat_pg_count,
                 COALESCE(SUM(a.size_bytes) FILTER (WHERE COALESCE(a.storage_provider, 'postgres') <> 'b2'), 0) AS chat_pg_bytes
          FROM message_attachments a
          JOIN messages m ON m.id = a.message_id
          GROUP BY m.sender_id
        ) ma ON ma.user_id = u.id
        ORDER BY (COALESCE(cf.cloud_bytes, 0) + COALESCE(ma.chat_b2_bytes, 0)) DESC, u.username ASC
      `),
      pool.query(`
        SELECT cf.id, cf.file_name AS "fileName", cf.size_bytes::bigint AS "sizeBytes",
               cf.category, cf.storage_provider AS "storageProvider",
               cf.created_at AS "createdAt", u.display_name AS "ownerName",
               'cloud' AS source
        FROM cloud_files cf
        JOIN users u ON u.id = cf.owner_id
        ORDER BY cf.created_at DESC
        LIMIT 10
      `),
      pool.query(`
        SELECT a.id, COALESCE(a.file_name, a.attachment_type) AS "fileName",
               a.size_bytes::bigint AS "sizeBytes", a.attachment_type AS category,
               COALESCE(a.storage_provider, 'postgres') AS "storageProvider",
               a.created_at AS "createdAt", u.display_name AS "ownerName",
               'chat' AS source
        FROM message_attachments a
        JOIN messages m ON m.id = a.message_id
        JOIN users u ON u.id = m.sender_id
        ORDER BY a.created_at DESC
        LIMIT 10
      `)
    ]);

    const t = totalsRes.rows[0] || {};
    const cloudBytes = Number(t.cloud_bytes || 0);
    const chatB2Bytes = Number(t.chat_b2_bytes || 0);
    const chatPgBytes = Number(t.chat_pg_bytes || 0);
    const totalB2Bytes = cloudBytes + chatB2Bytes;
    const usedPercent = Math.min(100, Number(((totalB2Bytes / FREE_TIER_BYTES) * 100).toFixed(2)));
    const warningLevel = usedPercent >= 95 ? 'critical' : usedPercent >= 80 ? 'warning' : 'ok';

    const recentFiles = [...recentCloudRes.rows, ...recentChatRes.rows]
      .map((r) => ({ ...r, sizeBytes: Number(r.sizeBytes || 0) }))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 15);

    const perAccount = perAccountRes.rows.map((r) => {
      const cBytes = Number(r.cloudBytes || 0);
      const cb2Bytes = Number(r.chatB2Bytes || 0);
      const cpgBytes = Number(r.chatPgBytes || 0);
      return {
        ...r,
        cloudBytes: cBytes,
        chatB2Bytes: cb2Bytes,
        chatPgBytes: cpgBytes,
        totalB2Bytes: cBytes + cb2Bytes,
        totalBytes: cBytes + cb2Bytes + cpgBytes
      };
    });

    return res.status(200).json({
      config: getB2PublicConfig(),
      probe,
      usage: {
        freeTierBytes: FREE_TIER_BYTES,
        totalB2Bytes,
        remainingB2Bytes: Math.max(0, FREE_TIER_BYTES - totalB2Bytes),
        usedPercent,
        warningLevel,
        cloudCount: Number(t.cloud_count || 0),
        cloudBytes,
        chatB2Count: Number(t.chat_b2_count || 0),
        chatB2Bytes,
        chatPgCount: Number(t.chat_pg_count || 0),
        chatPgBytes
      },
      perAccount,
      recentFiles
    });
  } catch (err) {
    return next(err);
  }
});

b2AdminRouter.post('/probe', async (req, res, next) => {
  try {
    const probe = await probeB2Availability();
    return res.status(200).json({ probe, config: getB2PublicConfig() });
  } catch (err) {
    return next(err);
  }
});
