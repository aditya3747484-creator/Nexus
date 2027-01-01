import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerId } from '../utils/partner.js';
import { getPartnerPresence, isUserConnected, resolveAvailabilityRow } from '../realtime/presence.js';

export const statusRouter = Router();

statusRouter.use(requireMessagingUser);

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_STATUS_IMAGE_BYTES = 3.5 * 1024 * 1024;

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

let storyReactionSchemaReady = false;
async function ensureStoryReactionSchema() {
  if (storyReactionSchemaReady) return;
  await pool.query(`
    ALTER TABLE user_statuses
      ADD COLUMN IF NOT EXISTS partner_reaction TEXT,
      ADD COLUMN IF NOT EXISTS partner_reacted_at TIMESTAMPTZ;
  `);
  storyReactionSchemaReady = true;
}

function formatStoryRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    statusType: row.status_type,
    textContent: row.text_content || '',
    bgColor: row.bg_color || 'violet',
    caption: row.caption || '',
    imageUrl: row.status_type === 'image' ? `/api/status/stories/${row.id}/image` : null,
    viewedByPartnerAt: row.viewed_by_partner_at || null,
    partnerReaction: row.partner_reaction || null,
    partnerReactedAt: row.partner_reacted_at || null,
    createdAt: row.created_at,
    expiresAt: row.expires_at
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

// ------------------------------------------------------------------------------
// 24-Hour WhatsApp-Style Status Stories
// ------------------------------------------------------------------------------

statusRouter.get('/stories', async (req, res, next) => {
  try {
    await ensureStoryReactionSchema();
    const partnerId = await getPartnerId(req.user.id);
    const ids = partnerId ? [req.user.id, partnerId] : [req.user.id];

    const { rows } = await pool.query(
      `SELECT id, user_id, status_type, text_content, bg_color, caption,
              viewed_by_partner_at, partner_reaction, partner_reacted_at, created_at, expires_at
       FROM user_statuses
       WHERE user_id = ANY($1::uuid[]) AND expires_at > NOW()
       ORDER BY created_at ASC`,
      [ids]
    );

    const mine = [];
    const partner = [];
    for (const row of rows) {
      const formatted = formatStoryRow(row);
      if (row.user_id === req.user.id) mine.push(formatted);
      else partner.push(formatted);
    }

    return res.status(200).json({ mine, partner });
  } catch (err) {
    return next(err);
  }
});

statusRouter.get('/stories/:id/image', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT mime_type, image_data
       FROM user_statuses
       WHERE id = $1 AND status_type = 'image' AND expires_at > NOW()`,
      [req.params.id]
    );
    const row = rows[0];
    if (!row || !row.image_data) {
      return res.status(404).json({ error: 'Status image not found.' });
    }
    res.setHeader('Content-Type', row.mime_type || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.status(200).send(row.image_data);
  } catch (err) {
    return next(err);
  }
});

statusRouter.post('/stories', async (req, res, next) => {
  const statusType = req.body?.statusType === 'image' ? 'image' : 'text';
  const textContent = typeof req.body?.textContent === 'string' ? req.body.textContent.trim().slice(0, 500) : '';
  const bgColor = typeof req.body?.bgColor === 'string' ? req.body.bgColor.trim().slice(0, 64) : 'violet';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 300) : '';

  let mimeType = null;
  let imageBuffer = null;

  if (statusType === 'text') {
    if (!textContent) {
      return res.status(400).json({ error: 'Status text cannot be empty.' });
    }
  } else {
    mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const base64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    if (!ALLOWED_IMAGE_TYPES.has(mimeType) || !base64) {
      return res.status(400).json({ error: 'Invalid status image.' });
    }
    imageBuffer = Buffer.from(base64, 'base64');
    if (imageBuffer.length === 0 || imageBuffer.length > MAX_STATUS_IMAGE_BYTES) {
      return res.status(400).json({ error: 'Status image is too large (max 3.5 MB).' });
    }
  }

  try {
    await ensureStoryReactionSchema();
    const { rows } = await pool.query(
      `INSERT INTO user_statuses (user_id, status_type, text_content, bg_color, caption, mime_type, image_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, user_id, status_type, text_content, bg_color, caption,
                 viewed_by_partner_at, partner_reaction, partner_reacted_at, created_at, expires_at`,
      [req.user.id, statusType, textContent || null, bgColor, caption || null, mimeType, imageBuffer]
    );

    const story = formatStoryRow(rows[0]);
    const partnerId = await getPartnerId(req.user.id);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('status:story_created', { story });
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('status:story_created', { story });
      }
    }

    return res.status(201).json({ story });
  } catch (err) {
    return next(err);
  }
});

statusRouter.post('/stories/:id/view', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE user_statuses
       SET viewed_by_partner_at = COALESCE(viewed_by_partner_at, NOW())
       WHERE id = $1 AND user_id <> $2 AND expires_at > NOW()
       RETURNING id, user_id, viewed_by_partner_at`,
      [req.params.id, req.user.id]
    );
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ error: 'Status not found.' });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${row.user_id}`).emit('status:story_viewed', {
        storyId: row.id,
        viewedByPartnerAt: row.viewed_by_partner_at
      });
    }

    return res.status(200).json({ ok: true, viewedByPartnerAt: row.viewed_by_partner_at });
  } catch (err) {
    return next(err);
  }
});

statusRouter.post('/stories/:id/react', async (req, res, next) => {
  try {
    await ensureStoryReactionSchema();
    const rawEmoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim().slice(0, 16) : '';
    const emoji = rawEmoji || null;

    const { rows } = await pool.query(
      `UPDATE user_statuses
       SET partner_reaction = $1::text,
           partner_reacted_at = CASE WHEN $1::text IS NULL THEN NULL ELSE NOW() END,
           viewed_by_partner_at = COALESCE(viewed_by_partner_at, NOW())
       WHERE id = $2 AND user_id <> $3 AND expires_at > NOW()
       RETURNING id, user_id, partner_reaction, partner_reacted_at, viewed_by_partner_at`,
      [emoji, req.params.id, req.user.id]
    );
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ error: 'Status not found.' });
    }

    const io = req.app.get('io');
    if (io) {
      const payload = {
        storyId: row.id,
        partnerReaction: row.partner_reaction || null,
        partnerReactedAt: row.partner_reacted_at || null,
        viewedByPartnerAt: row.viewed_by_partner_at
      };
      io.to(`user:${row.user_id}`).emit('status:story_reacted', payload);
      io.to(`user:${req.user.id}`).emit('status:story_reacted', payload);
    }

    return res.status(200).json({
      ok: true,
      storyId: row.id,
      partnerReaction: row.partner_reaction || null,
      partnerReactedAt: row.partner_reacted_at || null,
      viewedByPartnerAt: row.viewed_by_partner_at
    });
  } catch (err) {
    return next(err);
  }
});

statusRouter.delete('/stories/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM user_statuses WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Status not found.' });
    }

    const partnerId = await getPartnerId(req.user.id);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('status:story_deleted', {
        storyId: req.params.id,
        userId: req.user.id
      });
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('status:story_deleted', {
          storyId: req.params.id,
          userId: req.user.id
        });
      }
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ------------------------------------------------------------------------------
// Custom Presence, Availability Status & Privacy Controls
// ------------------------------------------------------------------------------

const VALID_PRESENCE_KEYS = new Set([
  'active', 'away', 'busy', 'dnd', 'studying', 'working',
  'gaming', 'sleeping', 'vacation', 'invisible', 'custom'
]);
const ALLOWED_DURATION_MINUTES = new Set([30, 60, 240, 480, 1440]);
const VALID_VISIBILITY = new Set(['everyone', 'contacts', 'nobody']);

async function fetchUserPrivacy(userId) {
  const { rows } = await pool.query(
    `SELECT
       COALESCE(presence_visibility, 'everyone') AS presence_visibility,
       COALESCE(share_last_seen, TRUE) AS share_last_seen,
       COALESCE(share_online_status, TRUE) AS share_online_status,
       COALESCE(share_custom_status, TRUE) AS share_custom_status,
       COALESCE(invisible_mode, FALSE) AS invisible_mode
     FROM user_settings
     WHERE user_id = $1`,
    [userId]
  );
  const r = rows[0] || {};
  return {
    presenceVisibility: r.presence_visibility || 'everyone',
    shareLastSeen: r.share_last_seen !== false,
    shareOnlineStatus: r.share_online_status !== false,
    shareCustomStatus: r.share_custom_status !== false,
    invisibleMode: Boolean(r.invisible_mode)
  };
}

async function fetchOwnAvailability(userId) {
  const { rows } = await pool.query(
    `SELECT presence_status, status_emoji, status_text, status_expires_at, default_status
     FROM user_live_status
     WHERE user_id = $1`,
    [userId]
  );
  return resolveAvailabilityRow(rows[0] || {});
}

statusRouter.get('/presence', async (req, res, next) => {
  try {
    const partnerId = await getPartnerId(req.user.id);
    const [mine, privacy, partnerPresence] = await Promise.all([
      fetchOwnAvailability(req.user.id),
      fetchUserPrivacy(req.user.id),
      partnerId ? getPartnerPresence(partnerId) : Promise.resolve(null)
    ]);
    return res.status(200).json({ mine, privacy, partner: partnerPresence });
  } catch (err) {
    return next(err);
  }
});

statusRouter.put('/presence', async (req, res, next) => {
  const rawKey = typeof req.body?.statusKey === 'string' ? req.body.statusKey.trim().toLowerCase() : 'active';
  const statusKey = VALID_PRESENCE_KEYS.has(rawKey) ? rawKey : 'active';
  const customEmoji = typeof req.body?.customEmoji === 'string' ? req.body.customEmoji.trim().slice(0, 16) : null;
  const customText = typeof req.body?.customText === 'string' ? req.body.customText.trim().slice(0, 40) : null;
  const durationMinutesRaw = Number(req.body?.durationMinutes);
  const expiresAt = ALLOWED_DURATION_MINUTES.has(durationMinutesRaw)
    ? new Date(Date.now() + durationMinutesRaw * 60 * 1000).toISOString()
    : null;

  try {
    await pool.query(
      `INSERT INTO user_live_status (user_id, presence_status, status_emoji, status_text, status_expires_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET presence_status = EXCLUDED.presence_status,
           status_emoji = EXCLUDED.status_emoji,
           status_text = EXCLUDED.status_text,
           status_expires_at = EXCLUDED.status_expires_at,
           updated_at = NOW()`,
      [
        req.user.id,
        statusKey,
        statusKey === 'custom' ? (customEmoji || '✨') : null,
        statusKey === 'custom' ? (customText || 'Custom Status') : null,
        statusKey === 'active' ? null : expiresAt
      ]
    );

    const [mine, partnerId, partnerView] = await Promise.all([
      fetchOwnAvailability(req.user.id),
      getPartnerId(req.user.id),
      getPartnerPresence(req.user.id)
    ]);

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('status:presence_updated', {
        userId: req.user.id,
        availability: mine
      });
      if (partnerId) {
        io.to(`user:${partnerId}`).emit('status:presence_updated', {
          userId: req.user.id,
          availability: partnerView.availability
        });
        io.to(`user:${partnerId}`).emit('presence:update', {
          userId: req.user.id,
          isOnline: partnerView.isOnline,
          lastSeenAt: partnerView.lastSeenAt,
          hidden: partnerView.hidden
        });
      }
    }

    return res.status(200).json({ availability: mine });
  } catch (err) {
    return next(err);
  }
});

statusRouter.put('/privacy', async (req, res, next) => {
  const vis = VALID_VISIBILITY.has(req.body?.presenceVisibility) ? req.body.presenceVisibility : 'everyone';
  const shareLastSeen = req.body?.shareLastSeen !== false;
  const shareOnlineStatus = req.body?.shareOnlineStatus !== false;
  const shareCustomStatus = req.body?.shareCustomStatus !== false;
  const invisibleMode = Boolean(req.body?.invisibleMode);

  try {
    await pool.query(
      `INSERT INTO user_settings (user_id, presence_visibility, share_last_seen, share_online_status, share_custom_status, invisible_mode, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET presence_visibility = EXCLUDED.presence_visibility,
           share_last_seen = EXCLUDED.share_last_seen,
           share_online_status = EXCLUDED.share_online_status,
           share_custom_status = EXCLUDED.share_custom_status,
           invisible_mode = EXCLUDED.invisible_mode,
           updated_at = NOW()`,
      [req.user.id, vis, shareLastSeen, shareOnlineStatus, shareCustomStatus, invisibleMode]
    );

    const [privacy, partnerId, partnerView] = await Promise.all([
      fetchUserPrivacy(req.user.id),
      getPartnerId(req.user.id),
      getPartnerPresence(req.user.id)
    ]);

    const io = req.app.get('io');
    if (io && partnerId) {
      io.to(`user:${partnerId}`).emit('presence:update', {
        userId: req.user.id,
        isOnline: partnerView.isOnline,
        lastSeenAt: partnerView.lastSeenAt,
        hidden: partnerView.hidden
      });
      io.to(`user:${partnerId}`).emit('status:presence_updated', {
        userId: req.user.id,
        availability: partnerView.availability
      });
    }

    return res.status(200).json({ privacy, isConnected: isUserConnected(req.user.id) });
  } catch (err) {
    return next(err);
  }
});
