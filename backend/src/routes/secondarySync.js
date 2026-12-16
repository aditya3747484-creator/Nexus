import { Router } from 'express';
import crypto from 'node:crypto';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { requireAdmin } from '../middleware/session.js';
import { isServerShutDown, setServerShutDown } from './health.js';

export const secondaryAdminRouter = Router();
export const secondaryPeerRouter = Router();

let schemaReady = false;
export async function ensureSecondarySchema() {
  if (schemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS secondary_server_config (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      secondary_url TEXT NOT NULL DEFAULT '',
      sync_secret TEXT NOT NULL DEFAULT '',
      routing_mode TEXT NOT NULL DEFAULT 'auto',
      keep_alive_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      max_db_mb INTEGER NOT NULL DEFAULT 400,
      last_sync_at TIMESTAMPTZ,
      last_sync_status TEXT,
      last_secondary_db_mb NUMERIC(10,2),
      last_ping_at TIMESTAMPTZ,
      last_ping_ok BOOLEAN,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO secondary_server_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  `);
  schemaReady = true;
}

async function getConfig() {
  await ensureSecondarySchema();
  const { rows } = await pool.query(`SELECT * FROM secondary_server_config WHERE id = 1`);
  return rows[0];
}

async function getLocalDbSizeMb() {
  const { rows } = await pool.query(`SELECT pg_database_size(current_database())::bigint AS bytes`);
  const bytes = Number(rows[0]?.bytes || 0);
  return { bytes, mb: Number((bytes / (1024 * 1024)).toFixed(2)) };
}

function getPeerSecret(cfgSecret = '') {
  return (cfgSecret || env.fedoraSyncSecret || env.sessionSecret || '').trim();
}

function verifyPeerSecret(req, res, next) {
  const provided = String(req.get('x-nexus-sync-secret') || '').trim();
  const expected = String(env.fedoraSyncSecret || env.sessionSecret || '').trim();
  if (!expected || !provided || provided.length !== expected.length) {
    return res.status(401).json({ error: 'Invalid secondary sync secret' });
  }
  const ok = crypto.timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));
  if (!ok) return res.status(401).json({ error: 'Invalid secondary sync secret' });
  return next();
}

// ---------- Peer endpoints (called on the Secondary server by Fedora) ----------
secondaryPeerRouter.get('/health', async (req, res, next) => {
  if (String(req.query?.light || '') === '1') {
    return res.status(200).json({
      ok: true,
      light: true,
      shutDown: isServerShutDown(),
      uptimeSeconds: Math.floor(process.uptime())
    });
  }
  try {
    const [size, countsRes] = await Promise.all([
      getLocalDbSizeMb(),
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM users) AS users_count,
           (SELECT COUNT(*)::int FROM messages) AS messages_count`
      ).catch(() => ({ rows: [{ users_count: null, messages_count: null }] }))
    ]);
    const counts = countsRes.rows[0] || {};
    return res.status(200).json({
      ok: true,
      dbBytes: size.bytes,
      dbMb: size.mb,
      usersCount: counts.users_count,
      messagesCount: counts.messages_count,
      uptimeSeconds: Math.floor(process.uptime())
    });
  } catch (err) {
    return next(err);
  }
});

secondaryPeerRouter.post('/control', verifyPeerSecret, (req, res) => {
  const action = String(req.body?.action || '').toLowerCase();
  if (action === 'shutdown') {
    setServerShutDown(true);
    return res.status(200).json({
      ok: true,
      status: 'shutdown',
      message: 'Secondary server is now shut down (503 maintenance mode).'
    });
  }
  if (action === 'restart') {
    setServerShutDown(false);
    res.status(200).json({
      ok: true,
      status: 'restarting',
      message: 'Secondary server is restarting... It will be back online in a few seconds.'
    });
    setTimeout(() => process.exit(0), 400);
    return;
  }
  return res.status(400).json({ error: 'Invalid control action' });
});

secondaryPeerRouter.get('/export', verifyPeerSecret, async (req, res, next) => {
  try {
    const since = req.query.since ? new Date(String(req.query.since)) : new Date(0);
    const validSince = Number.isNaN(since.getTime()) ? new Date(0) : since;

    const [msgsRes, storiesRes] = await Promise.all([
      pool.query(
        `SELECT id, sender_id, recipient_id, body, reply_to_id, client_message_id,
                is_edited, edited_at, is_deleted, deleted_at, created_at
         FROM messages
         WHERE created_at > $1
         ORDER BY created_at ASC
         LIMIT 500`,
        [validSince.toISOString()]
      ),
      pool.query(
        `SELECT id, user_id, status_type, text_content, bg_color, caption, mime_type,
                encode(image_data, 'base64') AS image_base64,
                viewed_by_partner_at, created_at, expires_at
         FROM user_statuses
         WHERE created_at > $1
         ORDER BY created_at ASC
         LIMIT 100`,
        [validSince.toISOString()]
      )
    ]);

    const msgIds = msgsRes.rows.map((m) => m.id);
    let attachments = [];
    let reactions = [];
    if (msgIds.length > 0) {
      const [attRes, reactRes] = await Promise.all([
        pool.query(
          `SELECT id, message_id, attachment_type, mime_type, file_name, size_bytes, duration_seconds,
                  encode(data, 'base64') AS data_base64, created_at
           FROM message_attachments
           WHERE message_id = ANY($1::uuid[])`,
          [msgIds]
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT message_id, user_id, emoji, created_at
           FROM message_reactions
           WHERE message_id = ANY($1::uuid[])`,
          [msgIds]
        ).catch(() => ({ rows: [] }))
      ]);
      attachments = attRes.rows;
      reactions = reactRes.rows;
    }

    const actRes = await pool.query(
      `SELECT id, user_id, device_id, event_type, item_id, item_title, category, metadata_json, created_at
       FROM activity_events
       WHERE created_at > $1
       ORDER BY created_at ASC
       LIMIT 500`,
      [validSince.toISOString()]
    ).catch(() => ({ rows: [] }));

    const size = await getLocalDbSizeMb();
    return res.status(200).json({
      ok: true,
      dbMb: size.mb,
      messages: msgsRes.rows,
      attachments,
      reactions,
      stories: storiesRes.rows,
      activityEvents: actRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

secondaryPeerRouter.post('/import', verifyPeerSecret, async (req, res, next) => {
  try {
    const users = Array.isArray(req.body?.users) ? req.body.users : [];
    const userSettings = Array.isArray(req.body?.userSettings) ? req.body.userSettings : [];
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const stories = Array.isArray(req.body?.stories) ? req.body.stories : [];

    // Upsert users without partner_id first, then link partner_id
    for (const u of users) {
      await pool.query(
        `INSERT INTO users (id, username, email, display_name, avatar_url, password_hash, role, is_active, preferences, nextcloud_allowed, activity_allowed, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::jsonb, '{}'::jsonb), COALESCE($10, FALSE), COALESCE($11, FALSE), COALESCE($12, NOW()))
         ON CONFLICT (id) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           avatar_url = EXCLUDED.avatar_url,
           password_hash = EXCLUDED.password_hash,
           is_active = EXCLUDED.is_active,
           preferences = EXCLUDED.preferences,
           nextcloud_allowed = EXCLUDED.nextcloud_allowed,
           activity_allowed = EXCLUDED.activity_allowed`,
        [
          u.id,
          u.username,
          u.email,
          u.display_name,
          u.avatar_url || null,
          u.password_hash,
          u.role || 'user',
          u.is_active !== false,
          JSON.stringify(u.preferences || {}),
          Boolean(u.nextcloud_allowed),
          Boolean(u.activity_allowed),
          u.created_at || null
        ]
      );
    }
    for (const u of users) {
      if (u.partner_id) {
        await pool.query(`UPDATE users SET partner_id = $1 WHERE id = $2`, [u.partner_id, u.id]).catch(() => {});
      }
    }
    for (const us of userSettings) {
      await pool.query(
        `INSERT INTO user_settings (user_id, read_receipts_enabled, typing_indicators_enabled, theme_mode, custom_wallpaper_url)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id) DO UPDATE SET
           read_receipts_enabled = EXCLUDED.read_receipts_enabled,
           typing_indicators_enabled = EXCLUDED.typing_indicators_enabled,
           theme_mode = EXCLUDED.theme_mode`,
        [
          us.user_id,
          us.read_receipts_enabled !== false,
          us.typing_indicators_enabled !== false,
          us.theme_mode || 'system',
          us.custom_wallpaper_url || null
        ]
      ).catch(() => {});
    }

    const attachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    const reactions = Array.isArray(req.body?.reactions) ? req.body.reactions : [];

    // Pass 1: Insert messages with reply_to_id = NULL so newest-first batching never fails FK
    let insertedMessages = 0;
    for (const m of messages) {
      const r = await pool.query(
        `INSERT INTO messages (id, sender_id, recipient_id, body, reply_to_id, client_message_id, is_edited, edited_at, is_deleted, deleted_at, created_at)
         VALUES ($1, $2, $3, $4, NULL, $5, COALESCE($6, FALSE), $7, COALESCE($8, FALSE), $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          m.id,
          m.sender_id,
          m.recipient_id,
          m.body,
          m.client_message_id || null,
          Boolean(m.is_edited),
          m.edited_at || null,
          Boolean(m.is_deleted),
          m.deleted_at || null,
          m.created_at
        ]
      ).catch(() => ({ rowCount: 0 }));
      insertedMessages += r.rowCount || 0;
    }
    // Pass 2: Link reply_to_id where parent exists
    for (const m of messages) {
      if (m.reply_to_id) {
        await pool.query(
          `UPDATE messages SET reply_to_id = $1
           WHERE id = $2 AND reply_to_id IS NULL AND EXISTS (SELECT 1 FROM messages p WHERE p.id = $1)`,
          [m.reply_to_id, m.id]
        ).catch(() => {});
      }
    }
    // Import attachments (photos/audio) & reactions
    let insertedAttachments = 0;
    for (const a of attachments) {
      if (!a.data_base64) continue;
      const buf = Buffer.from(a.data_base64, 'base64');
      const r = await pool.query(
        `INSERT INTO message_attachments (id, message_id, attachment_type, mime_type, file_name, size_bytes, duration_seconds, data, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, NOW()))
         ON CONFLICT (id) DO NOTHING`,
        [a.id, a.message_id, a.attachment_type, a.mime_type, a.file_name || null, Number(a.size_bytes || buf.length), a.duration_seconds || null, buf, a.created_at || null]
      ).catch(() => ({ rowCount: 0 }));
      insertedAttachments += r.rowCount || 0;
    }
    for (const rc of reactions) {
      await pool.query(
        `INSERT INTO message_reactions (message_id, user_id, emoji, created_at)
         VALUES ($1, $2, $3, COALESCE($4, NOW()))
         ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji`,
        [rc.message_id, rc.user_id, rc.emoji, rc.created_at || null]
      ).catch(() => {});
    }

    let insertedStories = 0;
    for (const st of stories) {
      const imgBuf = st.image_base64 ? Buffer.from(st.image_base64, 'base64') : null;
      const r = await pool.query(
        `INSERT INTO user_statuses (id, user_id, status_type, text_content, bg_color, caption, mime_type, image_data, viewed_by_partner_at, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          st.id,
          st.user_id,
          st.status_type,
          st.text_content,
          st.bg_color,
          st.caption,
          st.mime_type,
          imgBuf,
          st.viewed_by_partner_at,
          st.created_at,
          st.expires_at
        ]
      ).catch(() => ({ rowCount: 0 }));
      insertedStories += r.rowCount || 0;
    }

    const size = await getLocalDbSizeMb();
    return res.status(200).json({ ok: true, insertedMessages, insertedAttachments, insertedStories, dbMb: size.mb });
  } catch (err) {
    return next(err);
  }
});

secondaryPeerRouter.post('/prune', verifyPeerSecret, async (req, res, next) => {
  try {
    const targetMb = Math.max(50, Number(req.body?.targetMb || 360));
    const before = await getLocalDbSizeMb();
    let deletedCount = 0;

    if (before.mb > targetMb) {
      // 1. Delete expired 24h stories first
      const r1 = await pool.query(`DELETE FROM user_statuses WHERE expires_at <= NOW()`);
      deletedCount += r1.rowCount || 0;

      // 2. If still over targetMb, trim oldest messages in batches (keeping newest rows)
      let current = await getLocalDbSizeMb();
      let loops = 0;
      while (current.mb > targetMb && loops < 10) {
        const r2 = await pool.query(
          `DELETE FROM messages
           WHERE id IN (
             SELECT id FROM messages ORDER BY created_at ASC LIMIT 250
           )`
        );
        if (!r2.rowCount) break;
        deletedCount += r2.rowCount;
        loops += 1;
        current = await getLocalDbSizeMb();
      }
    }

    const after = await getLocalDbSizeMb();
    return res.status(200).json({
      ok: true,
      beforeMb: before.mb,
      afterMb: after.mb,
      deletedCount
    });
  } catch (err) {
    return next(err);
  }
});

// ---------- Core Ping + Sync-to-Fedora + 400MB Prune Logic ----------
export async function probeSecondaryHealth(cfg, { light = false } = {}) {
  const baseUrl = String(cfg?.secondary_url || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return { configured: false, online: false, dbMb: null };
  try {
    const suffix = light ? '?light=1' : '';
    const resp = await fetch(`${baseUrl}/api/secondary/health${suffix}`, {
      method: 'GET',
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      await pool.query(
        `UPDATE secondary_server_config SET last_ping_at = NOW(), last_ping_ok = FALSE WHERE id = 1`
      );
      return { configured: true, online: false, dbMb: cfg.last_secondary_db_mb ? Number(cfg.last_secondary_db_mb) : null };
    }
    const data = await resp.json().catch(() => null);
    const dbMb = typeof data?.dbMb === 'number' ? data.dbMb : null;
    await pool.query(
      `UPDATE secondary_server_config
       SET last_ping_at = NOW(), last_ping_ok = TRUE, last_secondary_db_mb = COALESCE($1, last_secondary_db_mb)
       WHERE id = 1`,
      [dbMb]
    );
    return { configured: true, online: true, dbMb };
  } catch {
    await pool.query(
      `UPDATE secondary_server_config SET last_ping_at = NOW(), last_ping_ok = FALSE WHERE id = 1`
    ).catch(() => {});
    return { configured: true, online: false, dbMb: cfg.last_secondary_db_mb ? Number(cfg.last_secondary_db_mb) : null };
  }
}

export async function runSecondarySyncAndTrim({ forcePrune = false } = {}) {
  const cfg = await getConfig();
  const baseUrl = String(cfg.secondary_url || '').trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return { ok: false, error: 'Secondary server URL is not configured.' };
  }

  const secret = getPeerSecret(cfg.sync_secret);
  const sinceIso = cfg.last_sync_at ? new Date(cfg.last_sync_at).toISOString() : new Date(0).toISOString();

  const expResp = await fetch(`${baseUrl}/api/secondary/export?since=${encodeURIComponent(sinceIso)}`, {
    method: 'GET',
    headers: { 'x-nexus-sync-secret': secret },
    signal: AbortSignal.timeout(20000)
  });

  if (!expResp.ok) {
    const errText = await expResp.text().catch(() => '');
    const msg = `Export failed (${expResp.status}): ${errText.slice(0, 120)}`;
    await pool.query(
      `UPDATE secondary_server_config SET last_sync_status = $1 WHERE id = 1`,
      [msg]
    );
    return { ok: false, error: msg };
  }

  const expData = await expResp.json();
  let importedMsgs = 0;
  let importedStories = 0;

  for (const m of expData.messages || []) {
    const r = await pool.query(
      `INSERT INTO messages (id, sender_id, recipient_id, body, reply_to_id, client_message_id, is_edited, edited_at, is_deleted, deleted_at, created_at)
       VALUES ($1, $2, $3, $4, NULL, $5, COALESCE($6, FALSE), $7, COALESCE($8, FALSE), $9, $10)
       ON CONFLICT (id) DO NOTHING`,
      [m.id, m.sender_id, m.recipient_id, m.body, m.client_message_id || null, Boolean(m.is_edited), m.edited_at || null, Boolean(m.is_deleted), m.deleted_at || null, m.created_at]
    ).catch(() => ({ rowCount: 0 }));
    importedMsgs += r.rowCount || 0;
  }
  for (const m of expData.messages || []) {
    if (m.reply_to_id) {
      await pool.query(
        `UPDATE messages SET reply_to_id = $1 WHERE id = $2 AND reply_to_id IS NULL AND EXISTS (SELECT 1 FROM messages p WHERE p.id = $1)`,
        [m.reply_to_id, m.id]
      ).catch(() => {});
    }
  }
  for (const a of expData.attachments || []) {
    if (!a.data_base64) continue;
    const buf = Buffer.from(a.data_base64, 'base64');
    await pool.query(
      `INSERT INTO message_attachments (id, message_id, attachment_type, mime_type, file_name, size_bytes, duration_seconds, data, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [a.id, a.message_id, a.attachment_type, a.mime_type, a.file_name || null, Number(a.size_bytes || buf.length), a.duration_seconds || null, buf, a.created_at || null]
    ).catch(() => {});
  }
  for (const rc of expData.reactions || []) {
    await pool.query(
      `INSERT INTO message_reactions (message_id, user_id, emoji, created_at)
       VALUES ($1, $2, $3, COALESCE($4, NOW()))
       ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji`,
      [rc.message_id, rc.user_id, rc.emoji, rc.created_at || null]
    ).catch(() => {});
  }
  for (const ev of expData.activityEvents || []) {
    await pool.query(
      `INSERT INTO activity_events (id, user_id, device_id, event_type, item_id, item_title, category, metadata_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::jsonb, '{}'::jsonb), COALESCE($9, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [ev.id, ev.user_id, ev.device_id, ev.event_type, ev.item_id || null, ev.item_title || null, ev.category || null, JSON.stringify(ev.metadata_json || {}), ev.created_at || null]
    ).catch(() => {});
  }

  for (const st of expData.stories || []) {
    const imgBuf = st.image_base64 ? Buffer.from(st.image_base64, 'base64') : null;
    const r = await pool.query(
      `INSERT INTO user_statuses (id, user_id, status_type, text_content, bg_color, caption, mime_type, image_data, viewed_by_partner_at, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO NOTHING`,
      [
        st.id,
        st.user_id,
        st.status_type,
        st.text_content,
        st.bg_color,
        st.caption,
        st.mime_type,
        imgBuf,
        st.viewed_by_partner_at,
        st.created_at,
        st.expires_at
      ]
    );
    importedStories += r.rowCount || 0;
  }

  let secondaryDbMb = typeof expData.dbMb === 'number' ? expData.dbMb : null;
  let prunedCount = 0;
  let pushedMsgs = 0;
  let pushedStories = 0;
  const maxMb = Number(cfg.max_db_mb || 400);
  const safeCapMb = Math.max(50, maxMb - 15);

  // Push Fedora users, active stories/photos, and chat history (newest first) to Secondary while under 400 MB cap
  if (secondaryDbMb === null || secondaryDbMb < safeCapMb) {
    try {
      const [usersRes, settingsRes, activeStoriesRes] = await Promise.all([
        pool.query(
          `SELECT id, username, email, display_name, avatar_url, password_hash, role, is_active,
                  COALESCE(preferences, '{}'::jsonb) AS preferences, partner_id,
                  COALESCE(nextcloud_allowed, FALSE) AS nextcloud_allowed,
                  COALESCE(activity_allowed, FALSE) AS activity_allowed, created_at
           FROM users`
        ),
        pool.query(`SELECT user_id, read_receipts_enabled, typing_indicators_enabled, theme_mode, custom_wallpaper_url FROM user_settings`).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT id, user_id, status_type, text_content, bg_color, caption, mime_type,
                  encode(image_data, 'base64') AS image_base64,
                  viewed_by_partner_at, created_at, expires_at
           FROM user_statuses
           WHERE expires_at > NOW()
           ORDER BY created_at DESC
           LIMIT 50`
        ).catch(() => ({ rows: [] }))
      ]);

      // Sync users & active stories first
      const initResp = await fetch(`${baseUrl}/api/secondary/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-nexus-sync-secret': secret },
        body: JSON.stringify({
          users: usersRes.rows,
          userSettings: settingsRes.rows,
          stories: activeStoriesRes.rows
        }),
        signal: AbortSignal.timeout(30000)
      });
      if (initResp.ok) {
        const initData = await initResp.json().catch(() => null);
        pushedStories += Number(initData?.insertedStories || 0);
        if (typeof initData?.dbMb === 'number') secondaryDbMb = initData.dbMb;
      }

      // Batch push messages + photos/attachments + reactions (newest first) until all synced or Secondary hits safeCapMb
      let offset = 0;
      const BATCH = 60;
      while (secondaryDbMb === null || secondaryDbMb < safeCapMb) {
        const msgBatch = await pool.query(
          `SELECT id, sender_id, recipient_id, body, reply_to_id, client_message_id,
                  is_edited, edited_at, is_deleted, deleted_at, created_at
           FROM messages
           ORDER BY created_at DESC
           LIMIT $1 OFFSET $2`,
          [BATCH, offset]
        );
        if (msgBatch.rows.length === 0) break;

        const batchIds = msgBatch.rows.map((r) => r.id);
        const [attBatch, reactBatch] = await Promise.all([
          pool.query(
            `SELECT id, message_id, attachment_type, mime_type, file_name, size_bytes, duration_seconds,
                    encode(data, 'base64') AS data_base64, created_at
             FROM message_attachments
             WHERE message_id = ANY($1::uuid[])`,
            [batchIds]
          ).catch(() => ({ rows: [] })),
          pool.query(
            `SELECT message_id, user_id, emoji, created_at
             FROM message_reactions
             WHERE message_id = ANY($1::uuid[])`,
            [batchIds]
          ).catch(() => ({ rows: [] }))
        ]);

        const impResp = await fetch(`${baseUrl}/api/secondary/import`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-nexus-sync-secret': secret },
          body: JSON.stringify({
            messages: msgBatch.rows,
            attachments: attBatch.rows,
            reactions: reactBatch.rows
          }),
          signal: AbortSignal.timeout(45000)
        });
        if (!impResp.ok) break;
        const impData = await impResp.json().catch(() => null);
        pushedMsgs += Number(impData?.insertedMessages || 0);
        if (typeof impData?.dbMb === 'number') secondaryDbMb = impData.dbMb;
        offset += BATCH;
        if (msgBatch.rows.length < BATCH) break;
      }
    } catch {
      // Non-fatal; status reflects whatever completed
    }
  }

  if ((secondaryDbMb !== null && secondaryDbMb >= maxMb) || forcePrune) {
    const targetMb = Math.max(50, maxMb - 40);
    const pruneResp = await fetch(`${baseUrl}/api/secondary/prune`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-nexus-sync-secret': secret
      },
      body: JSON.stringify({ targetMb }),
      signal: AbortSignal.timeout(20000)
    });
    if (pruneResp.ok) {
      const pData = await pruneResp.json().catch(() => ({}));
      if (typeof pData.afterMb === 'number') secondaryDbMb = pData.afterMb;
      prunedCount = Number(pData.deletedCount || 0);
    }
  }

  const statusText = `Synced +${importedMsgs} msgs, +${importedStories} stories${prunedCount ? ` · trimmed ${prunedCount} old rows` : ''}`;
  await pool.query(
    `UPDATE secondary_server_config
     SET last_sync_at = NOW(), last_sync_status = $1, last_secondary_db_mb = COALESCE($2, last_secondary_db_mb), updated_at = NOW()
     WHERE id = 1`,
    [statusText, secondaryDbMb]
  );

  return { ok: true, importedMsgs, importedStories, prunedCount, secondaryDbMb, statusText };
}

// ---------- Admin Endpoints ----------
secondaryAdminRouter.use(requireAdmin);

secondaryAdminRouter.get('/status', async (_req, res, next) => {
  try {
    const cfg = await getConfig();
    const [probe, localSize] = await Promise.all([
      probeSecondaryHealth(cfg),
      getLocalDbSizeMb()
    ]);
    const refreshed = await getConfig();
    return res.status(200).json({
      config: {
        secondaryUrl: refreshed.secondary_url || '',
        hasSecret: Boolean(refreshed.sync_secret),
        routingMode: refreshed.routing_mode || 'auto',
        keepAliveEnabled: Boolean(refreshed.keep_alive_enabled),
        maxDbMb: Number(refreshed.max_db_mb || 400),
        lastSyncAt: refreshed.last_sync_at,
        lastSyncStatus: refreshed.last_sync_status || '',
        lastSecondaryDbMb: probe.dbMb ?? (refreshed.last_secondary_db_mb ? Number(refreshed.last_secondary_db_mb) : null),
        lastPingAt: refreshed.last_ping_at,
        lastPingOk: refreshed.last_ping_ok
      },
      probe,
      primaryDbMb: localSize.mb
    });
  } catch (err) {
    return next(err);
  }
});

secondaryAdminRouter.put('/config', async (req, res, next) => {
  try {
    await ensureSecondarySchema();
    const secondaryUrl = typeof req.body?.secondaryUrl === 'string'
      ? req.body.secondaryUrl.trim().replace(/\/+$/, '').slice(0, 300)
      : '';
    const syncSecret = typeof req.body?.syncSecret === 'string' ? req.body.syncSecret.trim().slice(0, 200) : null;
    const routingMode = ['auto', 'primary', 'secondary'].includes(req.body?.routingMode)
      ? req.body.routingMode
      : 'auto';
    const keepAliveEnabled = req.body?.keepAliveEnabled !== false;
    const maxDbMb = Math.min(480, Math.max(100, Number.parseInt(req.body?.maxDbMb, 10) || 400));

    await pool.query(
      `UPDATE secondary_server_config
       SET secondary_url = $1,
           sync_secret = COALESCE($2, sync_secret),
           routing_mode = $3,
           keep_alive_enabled = $4,
           max_db_mb = $5,
           updated_at = NOW()
       WHERE id = 1`,
      [secondaryUrl, syncSecret && syncSecret.length > 0 ? syncSecret : null, routingMode, keepAliveEnabled, maxDbMb]
    );
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

secondaryAdminRouter.post('/sync-now', async (req, res, next) => {
  try {
    const forcePrune = Boolean(req.body?.forcePrune);
    const result = await runSecondarySyncAndTrim({ forcePrune });
    if (!result.ok) return res.status(502).json(result);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

secondaryAdminRouter.post('/test-ping', async (_req, res, next) => {
  try {
    const cfg = await getConfig();
    const baseUrl = String(cfg?.secondary_url || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      return res.status(400).json({ ok: false, configured: false, error: 'Secondary URL is not configured.' });
    }
    const t0 = Date.now();
    try {
      const resp = await fetch(`${baseUrl}/api/secondary/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(15000)
      });
      const latencyMs = Date.now() - t0;
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.ok) {
        await pool.query(
          `UPDATE secondary_server_config SET last_ping_at = NOW(), last_ping_ok = FALSE WHERE id = 1`
        );
        return res.status(502).json({
          ok: false,
          configured: true,
          online: false,
          latencyMs,
          error: `Secondary returned HTTP ${resp.status}`
        });
      }
      const dbMb = typeof data.dbMb === 'number' ? data.dbMb : null;
      await pool.query(
        `UPDATE secondary_server_config
         SET last_ping_at = NOW(), last_ping_ok = TRUE, last_secondary_db_mb = COALESCE($1, last_secondary_db_mb)
         WHERE id = 1`,
        [dbMb]
      );
      return res.status(200).json({
        ok: true,
        configured: true,
        online: true,
        latencyMs,
        dbMb,
        usersCount: data.usersCount ?? null,
        messagesCount: data.messagesCount ?? null,
        uptimeSeconds: data.uptimeSeconds ?? null,
        keepAliveEnabled: Boolean(cfg.keep_alive_enabled),
        testedAt: new Date().toISOString()
      });
    } catch (err) {
      const latencyMs = Date.now() - t0;
      await pool.query(
        `UPDATE secondary_server_config SET last_ping_at = NOW(), last_ping_ok = FALSE WHERE id = 1`
      ).catch(() => {});
      return res.status(502).json({
        ok: false,
        configured: true,
        online: false,
        latencyMs,
        error: err?.name === 'TimeoutError' ? 'Timed out after 15s (Render may still be waking up)' : (err?.message || 'Unreachable')
      });
    }
  } catch (err) {
    return next(err);
  }
});

secondaryAdminRouter.post('/test-full', async (_req, res, next) => {
  try {
    const cfg = await getConfig();
    const baseUrl = String(cfg?.secondary_url || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      return res.status(400).json({ ok: false, configured: false, error: 'Secondary URL is not configured.' });
    }
    const result = {
      ok: false,
      configured: true,
      healthOk: false,
      authOk: false,
      latencyMs: null,
      dbMb: null,
      usersCount: null,
      messagesCount: null,
      uptimeSeconds: null,
      error: null
    };
    const t0 = Date.now();
    try {
      const hResp = await fetch(`${baseUrl}/api/secondary/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(15000)
      });
      result.latencyMs = Date.now() - t0;
      const hData = await hResp.json().catch(() => null);
      if (!hResp.ok || !hData?.ok) {
        result.error = `Health check failed (HTTP ${hResp.status})`;
        return res.status(502).json(result);
      }
      result.healthOk = true;
      result.dbMb = typeof hData.dbMb === 'number' ? hData.dbMb : null;
      result.usersCount = hData.usersCount ?? null;
      result.messagesCount = hData.messagesCount ?? null;
      result.uptimeSeconds = hData.uptimeSeconds ?? null;
    } catch (err) {
      result.latencyMs = Date.now() - t0;
      result.error = err?.message || 'Secondary health check unreachable';
      return res.status(502).json(result);
    }

    if (!cfg.sync_secret) {
      result.error = 'Sync secret is not set on Fedora Admin.';
      return res.status(200).json(result);
    }
    try {
      const sinceIso = new Date(Date.now() - 60000).toISOString();
      const eResp = await fetch(`${baseUrl}/api/secondary/export?since=${encodeURIComponent(sinceIso)}`, {
        headers: { 'x-nexus-sync-secret': cfg.sync_secret },
        signal: AbortSignal.timeout(10000)
      });
      if (!eResp.ok) {
        const errBody = await eResp.json().catch(() => ({}));
        result.error = errBody?.error || `Sync secret mismatch (HTTP ${eResp.status})`;
        return res.status(200).json(result);
      }
      result.authOk = true;
      result.ok = true;
      return res.status(200).json(result);
    } catch (err) {
      result.error = err?.message || 'Sync auth check failed';
      return res.status(200).json(result);
    }
  } catch (err) {
    return next(err);
  }
});

async function sendSecondaryControl(action) {
  const cfg = await getConfig();
  const baseUrl = String(cfg?.secondary_url || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return { ok: false, status: 400, error: 'Secondary URL is not configured.' };
  if (!cfg.sync_secret) return { ok: false, status: 400, error: 'Sync secret is not configured.' };
  try {
    const resp = await fetch(`${baseUrl}/api/secondary/control`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-nexus-sync-secret': cfg.sync_secret
      },
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(15000)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, status: resp.status, error: data?.error || `Secondary returned HTTP ${resp.status}` };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, status: 502, error: err?.message || 'Could not reach secondary server' };
  }
}

secondaryAdminRouter.post('/shutdown', async (_req, res, next) => {
  try {
    const r = await sendSecondaryControl('shutdown');
    if (!r.ok) return res.status(r.status || 502).json(r);
    return res.status(200).json(r);
  } catch (err) {
    return next(err);
  }
});

secondaryAdminRouter.post('/restart', async (_req, res, next) => {
  try {
    const r = await sendSecondaryControl('restart');
    if (!r.ok) return res.status(r.status || 502).json(r);
    return res.status(200).json(r);
  } catch (err) {
    return next(err);
  }
});

// ---------- Background 10-Minute Keep-Alive & 400MB Auto-Sync Loop ----------
let workerStarted = false;
export function startSecondaryKeepAliveWorker() {
  if (workerStarted) return;
  workerStarted = true;
  const TEN_MIN_MS = 10 * 60 * 1000;
  setInterval(async () => {
    try {
      const cfg = await getConfig();
      if (!cfg?.secondary_url) return;
      if (cfg.keep_alive_enabled) {
        const probe = await probeSecondaryHealth(cfg, { light: true });
        if (probe.online && typeof probe.dbMb === 'number' && probe.dbMb >= Number(cfg.max_db_mb || 400)) {
          await runSecondarySyncAndTrim({ forcePrune: true });
        }
      }
    } catch {
      // Ignore background errors
    }
  }, TEN_MIN_MS);
}
