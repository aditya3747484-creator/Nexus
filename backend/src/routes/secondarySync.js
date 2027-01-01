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

let _warnedSyncFallback = false;

function verifyPeerSecret(req, res, next) {
  const provided = String(req.get('x-nexus-sync-secret') || '').trim();
  const dedicated = String(env.fedoraSyncSecret || '').trim();
  const expected = dedicated || String(env.sessionSecret || '').trim();
  if (!dedicated && !_warnedSyncFallback) {
    _warnedSyncFallback = true;
    console.warn('[SECURITY] FEDORA_SYNC_SECRET not set; peer sync is temporarily falling back to SESSION_SECRET. Set a dedicated FEDORA_SYNC_SECRET in .env.');
  }
  if (!expected || !provided) {
    return res.status(401).json({ error: 'Invalid secondary sync secret' });
  }
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return res.status(401).json({ error: 'Invalid secondary sync secret' });
  }
  const ok = crypto.timingSafeEqual(providedBuf, expectedBuf);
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

async function importParityBundle(body) {
  const users = Array.isArray(body?.users) ? body.users : [];
  const userSettings = Array.isArray(body?.userSettings) ? body.userSettings : [];
  const appConfig = Array.isArray(body?.appConfig) ? body.appConfig : [];
  const pushSubscriptions = Array.isArray(body?.pushSubscriptions) ? body.pushSubscriptions : [];
  const announcements = Array.isArray(body?.announcements) ? body.announcements : [];
  const adminNotes = Array.isArray(body?.adminNotes) ? body.adminNotes : [];
  const adminChatMessages = Array.isArray(body?.adminChatMessages) ? body.adminChatMessages : [];
  const liveStatuses = Array.isArray(body?.liveStatuses) ? body.liveStatuses : [];
  const gameStates = Array.isArray(body?.gameStates) ? body.gameStates : [];
  const journalEntries = Array.isArray(body?.journalEntries) ? body.journalEntries : [];
  const cloudFiles = Array.isArray(body?.cloudFiles) ? body.cloudFiles : [];
  const memories = Array.isArray(body?.memories) ? body.memories : [];
  const ecoNotes = Array.isArray(body?.ecoNotes) ? body.ecoNotes : [];
  const ecoVaultItems = Array.isArray(body?.ecoVaultItems) ? body.ecoVaultItems : [];
  const soundboardClips = Array.isArray(body?.soundboardClips) ? body.soundboardClips : [];
  const callLogs = Array.isArray(body?.callLogs) ? body.callLogs : [];
  const musicPlaylists = Array.isArray(body?.musicPlaylists) ? body.musicPlaylists : [];
  const musicPlaylistItems = Array.isArray(body?.musicPlaylistItems) ? body.musicPlaylistItems : [];
  const nextunePreferences = Array.isArray(body?.nextunePreferences) ? body.nextunePreferences : [];
  const nextunePlaylists = Array.isArray(body?.nextunePlaylists) ? body.nextunePlaylists : [];
  const nextunePlaylistItems = Array.isArray(body?.nextunePlaylistItems) ? body.nextunePlaylistItems : [];
  const nextuneLikedTracks = Array.isArray(body?.nextuneLikedTracks) ? body.nextuneLikedTracks : [];
  const nextuneHistory = Array.isArray(body?.nextuneHistory) ? body.nextuneHistory : [];
  const nextubeVideos = Array.isArray(body?.nextubeVideos) ? body.nextubeVideos : [];
  const nextubeInterests = Array.isArray(body?.nextubeInterests) ? body.nextubeInterests : [];
  const nextubeFollowed = Array.isArray(body?.nextubeFollowed) ? body.nextubeFollowed : [];
  const nextubeHistory = Array.isArray(body?.nextubeHistory) ? body.nextubeHistory : [];
  const nextubeSaved = Array.isArray(body?.nextubeSaved) ? body.nextubeSaved : [];
  const nextubePreferences = Array.isArray(body?.nextubePreferences) ? body.nextubePreferences : [];
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const attachments = Array.isArray(body?.attachments) ? body.attachments : [];
  const reactions = Array.isArray(body?.reactions) ? body.reactions : [];
  const receipts = Array.isArray(body?.receipts) ? body.receipts : [];
  const stories = Array.isArray(body?.stories) ? body.stories : [];
  const activityEvents = Array.isArray(body?.activityEvents) ? body.activityEvents : [];
  const favouriteMessages = Array.isArray(body?.favouriteMessages) ? body.favouriteMessages : [];
  const scheduledMessages = Array.isArray(body?.scheduledMessages) ? body.scheduledMessages : [];

  // 1. Users (without partner_id first, then link partner_id)
  for (const u of users) {
    await pool.query(
      `INSERT INTO users (id, username, email, display_name, avatar_url, password_hash, role, is_active, preferences, nextcloud_allowed, activity_allowed, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::jsonb, '{}'::jsonb), COALESCE($10, FALSE), COALESCE($11, FALSE), COALESCE($12, NOW()))
       ON CONFLICT (id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         avatar_url = EXCLUDED.avatar_url,
         password_hash = EXCLUDED.password_hash,
         is_active = EXCLUDED.is_active,
         preferences = COALESCE(users.preferences, '{}'::jsonb) || COALESCE(EXCLUDED.preferences, '{}'::jsonb),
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
    ).catch(() => {});
  }
  for (const u of users) {
    if (u.partner_id) {
      await pool.query(`UPDATE users SET partner_id = $1 WHERE id = $2`, [u.partner_id, u.id]).catch(() => {});
    }
  }

  // 2. User Settings (exact schema columns)
  for (const us of userSettings) {
    await pool.query(
      `INSERT INTO user_settings (
         user_id, theme, share_online_status, share_read_receipts,
         share_typing_indicator, share_security_events, notify_new_login, notify_new_message, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, NOW()))
       ON CONFLICT (user_id) DO UPDATE SET
         theme = EXCLUDED.theme,
         share_online_status = EXCLUDED.share_online_status,
         share_read_receipts = EXCLUDED.share_read_receipts,
         share_typing_indicator = EXCLUDED.share_typing_indicator,
         share_security_events = EXCLUDED.share_security_events,
         notify_new_login = EXCLUDED.notify_new_login,
         notify_new_message = EXCLUDED.notify_new_message,
         updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= user_settings.updated_at`,
      [
        us.user_id,
        us.theme || 'system',
        us.share_online_status !== false,
        us.share_read_receipts !== false,
        us.share_typing_indicator !== false,
        us.share_security_events !== false,
        us.notify_new_login !== false,
        us.notify_new_message !== false,
        us.updated_at || null
      ]
    ).catch(() => {});
  }

  // 3. App Config (VAPID keys so Web Push works identically on Primary & Secondary)
  for (const cfgRow of appConfig) {
    await pool.query(
      `INSERT INTO nexus_app_config (key, value, updated_at)
       VALUES ($1, $2::jsonb, COALESCE($3, NOW()))
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      [cfgRow.key, JSON.stringify(cfgRow.value), cfgRow.updated_at || null]
    ).catch(() => {});
  }

  // 4. Push Subscriptions
  for (const ps of pushSubscriptions) {
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, disguised, notif_text, updated_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, FALSE), COALESCE($6, 'A new song was added'), COALESCE($7, NOW()))
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         disguised = EXCLUDED.disguised,
         notif_text = EXCLUDED.notif_text,
         updated_at = EXCLUDED.updated_at`,
      [ps.user_id, ps.endpoint, ps.p256dh, ps.auth, Boolean(ps.disguised), ps.notif_text || 'A new song was added', ps.updated_at || null]
    ).catch(() => {});
  }

  // 5. Announcements
  for (const an of announcements) {
    await pool.query(
      `INSERT INTO announcements (id, title, body, priority, is_pinned, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, COALESCE($4, 'normal'), COALESCE($5, FALSE), $6, COALESCE($7, NOW()), COALESCE($8, NOW()))
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         body = EXCLUDED.body,
         priority = EXCLUDED.priority,
         is_pinned = EXCLUDED.is_pinned,
         updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= announcements.updated_at`,
      [an.id, an.title, an.body, an.priority || 'normal', Boolean(an.is_pinned), an.created_by || null, an.created_at || null, an.updated_at || null]
    ).catch(() => {});
  }

  // 6. Admin Notes & Admin Chat Messages
  for (const note of adminNotes) {
    await pool.query(
      `INSERT INTO admin_notes (id, title, content, category, status, is_pinned, source_user_id, source_username, source_message_id, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, COALESCE($4, 'general'), COALESCE($5, 'open'), COALESCE($6, FALSE), $7, $8, $9, $10, COALESCE($11, NOW()), COALESCE($12, NOW()))
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         content = EXCLUDED.content,
         category = EXCLUDED.category,
         status = EXCLUDED.status,
         is_pinned = EXCLUDED.is_pinned,
         updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= admin_notes.updated_at`,
      [
        note.id, note.title || 'Note', note.content, note.category || 'general', note.status || 'open',
        Boolean(note.is_pinned), note.source_user_id || null, note.source_username || null,
        note.source_message_id || null, note.created_by || null, note.created_at || null, note.updated_at || null
      ]
    ).catch(() => {});
  }
  for (const ac of adminChatMessages) {
    await pool.query(
      `INSERT INTO admin_chat_messages (id, user_id, sender_id, sender_role, body, message_type, enquiry_category, enquiry_status, saved_to_note_id, created_at)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'chat'), $7, $8, $9, COALESCE($10, NOW()))
       ON CONFLICT (id) DO UPDATE SET
         enquiry_status = COALESCE(EXCLUDED.enquiry_status, admin_chat_messages.enquiry_status),
         saved_to_note_id = COALESCE(EXCLUDED.saved_to_note_id, admin_chat_messages.saved_to_note_id)`,
      [
        ac.id, ac.user_id, ac.sender_id, ac.sender_role, ac.body, ac.message_type || 'chat',
        ac.enquiry_category || null, ac.enquiry_status || null, ac.saved_to_note_id || null, ac.created_at || null
      ]
    ).catch(() => {});
  }

  // 7. Live Status, Game State, Journal, Memories, Soundboard, Call Logs
  for (const ls of liveStatuses) {
    await pool.query(
      `INSERT INTO user_live_status (user_id, mood_emoji, mood_label, floating_note, floating_expires_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, NOW()))
       ON CONFLICT (user_id) DO UPDATE SET
         mood_emoji = EXCLUDED.mood_emoji,
         mood_label = EXCLUDED.mood_label,
         floating_note = EXCLUDED.floating_note,
         floating_expires_at = EXCLUDED.floating_expires_at,
         updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= user_live_status.updated_at`,
      [ls.user_id, ls.mood_emoji || null, ls.mood_label || null, ls.floating_note || null, ls.floating_expires_at || null, ls.updated_at || null]
    ).catch(() => {});
  }
  for (const gs of gameStates) {
    await pool.query(
      `INSERT INTO couple_game_state (game_key, state_json, updated_by, updated_at)
       VALUES ($1, COALESCE($2::jsonb, '{}'::jsonb), $3, COALESCE($4, NOW()))
       ON CONFLICT (game_key) DO UPDATE SET
         state_json = EXCLUDED.state_json,
         updated_by = EXCLUDED.updated_by,
         updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= couple_game_state.updated_at`,
      [gs.game_key, JSON.stringify(gs.state_json || {}), gs.updated_by || null, gs.updated_at || null]
    ).catch(() => {});
  }
  for (const je of journalEntries) {
    await pool.query(
      `INSERT INTO journal_entries (id, author_id, title, content, mood_tag, entry_date, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, CURRENT_DATE), COALESCE($7, NOW()), COALESCE($8, NOW()))
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         content = EXCLUDED.content,
         mood_tag = EXCLUDED.mood_tag,
         entry_date = EXCLUDED.entry_date,
         updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= journal_entries.updated_at`,
      [je.id, je.author_id, je.title, je.content, je.mood_tag || null, je.entry_date || null, je.created_at || null, je.updated_at || null]
    ).catch(() => {});
  }

  for (const en of ecoNotes) {
    if (!en?.id || !en?.user_id || !en?.title) continue;
    await pool.query(
      `INSERT INTO eco_notes (id, user_id, app_name, folder, title, content, tags, status, pinned, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, NOW()), COALESCE($11, NOW()))
       ON CONFLICT (id) DO UPDATE SET
         app_name = EXCLUDED.app_name, folder = EXCLUDED.folder, title = EXCLUDED.title,
         content = EXCLUDED.content, tags = EXCLUDED.tags, status = EXCLUDED.status,
         pinned = EXCLUDED.pinned, updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= eco_notes.updated_at`,
      [en.id, en.user_id, en.app_name || 'Nexus', en.folder || 'Planning', en.title, en.content || '', en.tags || [], en.status || 'idea', Boolean(en.pinned), en.created_at || null, en.updated_at || null]
    ).catch(() => {});
  }

  for (const ev of ecoVaultItems) {
    if (!ev?.id || !ev?.user_id || !ev?.label || !ev?.ciphertext) continue;
    await pool.query(
      `INSERT INTO eco_vault_items (id, user_id, category, label, username, url, ciphertext, iv, salt, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, NOW()), COALESCE($11, NOW()))
       ON CONFLICT (id) DO UPDATE SET
         category = EXCLUDED.category, label = EXCLUDED.label, username = EXCLUDED.username,
         url = EXCLUDED.url, ciphertext = EXCLUDED.ciphertext, iv = EXCLUDED.iv,
         salt = EXCLUDED.salt, updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= eco_vault_items.updated_at`,
      [ev.id, ev.user_id, ev.category || 'password', ev.label, ev.username || null, ev.url || null, ev.ciphertext, ev.iv, ev.salt, ev.created_at || null, ev.updated_at || null]
    ).catch(() => {});
  }
  for (const mem of memories) {
    if (!mem.image_base64) continue;
    const imgBuf = Buffer.from(mem.image_base64, 'base64');
    await pool.query(
      `INSERT INTO memories (id, created_by, title, caption, memory_date, mime_type, image_data, created_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_DATE), $6, $7, COALESCE($8, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [mem.id, mem.created_by, mem.title, mem.caption || null, mem.memory_date || null, mem.mime_type, imgBuf, mem.created_at || null]
    ).catch(() => {});
  }
  for (const clip of soundboardClips) {
    await pool.query(
      `INSERT INTO soundboard_clips (id, user_id, name, emoji, mime_type, audio_base64, created_at)
       VALUES ($1, $2, $3, COALESCE($4, '🔊'), COALESCE($5, 'audio/mpeg'), $6, COALESCE($7, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [clip.id, clip.user_id, clip.name, clip.emoji || '🔊', clip.mime_type || 'audio/mpeg', clip.audio_base64, clip.created_at || null]
    ).catch(() => {});
  }
  for (const cf of cloudFiles) {
    if (!cf?.id || !cf?.owner_id || !cf?.storage_key) continue;
    try {
      await pool.query(
        `INSERT INTO cloud_files (id, owner_id, file_name, mime_type, category, size_bytes, storage_provider, storage_key, notes, created_at)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::timestamptz, NOW()))
         ON CONFLICT (id) DO UPDATE SET
           file_name = EXCLUDED.file_name,
           notes = EXCLUDED.notes,
           category = EXCLUDED.category`,
        [
          cf.id,
          cf.owner_id,
          cf.file_name || 'file',
          cf.mime_type || 'application/octet-stream',
          cf.category || 'document',
          Number(cf.size_bytes || 0),
          cf.storage_provider || 'b2',
          cf.storage_key,
          cf.notes || null,
          cf.created_at || null
        ]
      );
    } catch {
      // ignore missing user / conflict safely
    }
  }

  for (const cl of callLogs) {
    await pool.query(
      `INSERT INTO call_logs (id, call_id, conversation_id, caller_id, callee_id, call_type, room_name, status, end_reason, started_at, answered_at, ended_at, duration_sec, relay_synced_at, created_at)
       VALUES ($1, $2, COALESCE($3, 'direct'), $4, $5, COALESCE($6, 'audio'), COALESCE($7, ''), COALESCE($8, 'ringing'), $9, COALESCE($10, NOW()), $11, $12, COALESCE($13, 0), $14, COALESCE($15, NOW()))
       ON CONFLICT (call_id) DO UPDATE SET
         status = EXCLUDED.status,
         end_reason = COALESCE(EXCLUDED.end_reason, call_logs.end_reason),
         answered_at = COALESCE(EXCLUDED.answered_at, call_logs.answered_at),
         ended_at = COALESCE(EXCLUDED.ended_at, call_logs.ended_at),
         duration_sec = GREATEST(call_logs.duration_sec, EXCLUDED.duration_sec)`,
      [
        cl.id, cl.call_id, cl.conversation_id || 'direct', cl.caller_id, cl.callee_id,
        cl.call_type || 'audio', cl.room_name || '', cl.status || 'ringing', cl.end_reason || null,
        cl.started_at || null, cl.answered_at || null, cl.ended_at || null,
        Number(cl.duration_sec || 0), cl.relay_synced_at || null, cl.created_at || null
      ]
    ).catch(() => {});
  }

  // 8. Music Playlists, NexTune & Nextube
  for (const mp of musicPlaylists) {
    await pool.query(
      `INSERT INTO music_playlists (id, created_by, name, created_at)
       VALUES ($1, $2, $3, COALESCE($4, NOW())) ON CONFLICT (id) DO NOTHING`,
      [mp.id, mp.created_by || null, mp.name, mp.created_at || null]
    ).catch(() => {});
  }
  for (const mpi of musicPlaylistItems) {
    await pool.query(
      `INSERT INTO music_playlist_items (id, playlist_id, track_id, external_key, title, artist, album, cover_url, source_type, stream_url, youtube_video_id, added_by, created_at)
       VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, COALESCE($8, 'track'), $9, $10, $11, COALESCE($12, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [
        mpi.id, mpi.playlist_id, mpi.external_key || null, mpi.title || null, mpi.artist || null,
        mpi.album || null, mpi.cover_url || null, mpi.source_type || 'track', mpi.stream_url || null,
        mpi.youtube_video_id || null, mpi.added_by || null, mpi.created_at || null
      ]
    ).catch(() => {});
  }
  for (const np of nextunePreferences) {
    await pool.query(
      `INSERT INTO nextune_preferences (user_id, active_player, updated_at)
       VALUES ($1, COALESCE($2, 'nextune'), COALESCE($3, NOW()))
       ON CONFLICT (user_id) DO UPDATE SET active_player = EXCLUDED.active_player, updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= nextune_preferences.updated_at`,
      [np.user_id, np.active_player || 'nextune', np.updated_at || null]
    ).catch(() => {});
  }
  for (const npl of nextunePlaylists) {
    await pool.query(
      `INSERT INTO nextune_playlists (id, user_id, name, description, cover_url, created_at)
       VALUES ($1, $2, $3, COALESCE($4, ''), COALESCE($5, ''), COALESCE($6, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [npl.id, npl.user_id, npl.name, npl.description || '', npl.cover_url || '', npl.created_at || null]
    ).catch(() => {});
  }
  for (const npi of nextunePlaylistItems) {
    await pool.query(
      `INSERT INTO nextune_playlist_items (id, playlist_id, video_id, title, artist, thumbnail_url, duration_text, added_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, ''), COALESCE($6, ''), COALESCE($7, ''), COALESCE($8, NOW()))
       ON CONFLICT (playlist_id, video_id) DO NOTHING`,
      [npi.id, npi.playlist_id, npi.video_id, npi.title, npi.artist || '', npi.thumbnail_url || '', npi.duration_text || '', npi.added_at || null]
    ).catch(() => {});
  }
  for (const nlt of nextuneLikedTracks) {
    await pool.query(
      `INSERT INTO nextune_liked_tracks (user_id, video_id, title, artist, thumbnail_url, duration_text, liked_at)
       VALUES ($1, $2, $3, COALESCE($4, ''), COALESCE($5, ''), COALESCE($6, ''), COALESCE($7, NOW()))
       ON CONFLICT (user_id, video_id) DO NOTHING`,
      [nlt.user_id, nlt.video_id, nlt.title, nlt.artist || '', nlt.thumbnail_url || '', nlt.duration_text || '', nlt.liked_at || null]
    ).catch(() => {});
  }
  for (const nh of nextuneHistory) {
    await pool.query(
      `INSERT INTO nextune_history (id, user_id, video_id, title, artist, thumbnail_url, duration_text, played_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, ''), COALESCE($6, ''), COALESCE($7, ''), COALESCE($8, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [nh.id, nh.user_id, nh.video_id, nh.title, nh.artist || '', nh.thumbnail_url || '', nh.duration_text || '', nh.played_at || null]
    ).catch(() => {});
  }
  for (const nv of nextubeVideos) {
    await pool.query(
      `INSERT INTO nextube_videos (video_id, title, channel_id, channel_title, thumbnail_url, duration_text, duration_sec, is_short, topic, view_count, published_at, is_unavailable, cached_at)
       VALUES ($1, $2, COALESCE($3, ''), COALESCE($4, ''), COALESCE($5, ''), COALESCE($6, ''), COALESCE($7, 0), COALESCE($8, FALSE), COALESCE($9, 'general'), COALESCE($10, 0), $11, COALESCE($12, FALSE), COALESCE($13, NOW()))
       ON CONFLICT (video_id) DO NOTHING`,
      [nv.video_id, nv.title, nv.channel_id || '', nv.channel_title || '', nv.thumbnail_url || '', nv.duration_text || '', Number(nv.duration_sec || 0), Boolean(nv.is_short), nv.topic || 'general', Number(nv.view_count || 0), nv.published_at || null, Boolean(nv.is_unavailable), nv.cached_at || null]
    ).catch(() => {});
  }
  for (const nui of nextubeInterests) {
    await pool.query(
      `INSERT INTO nextube_user_interests (user_id, topic, score, explicit_selected, updated_at)
       VALUES ($1, $2, COALESCE($3, 0), COALESCE($4, FALSE), COALESCE($5, NOW()))
       ON CONFLICT (user_id, topic) DO UPDATE SET score = GREATEST(nextube_user_interests.score, EXCLUDED.score), explicit_selected = EXCLUDED.explicit_selected, updated_at = EXCLUDED.updated_at`,
      [nui.user_id, nui.topic, Number(nui.score || 0), Boolean(nui.explicit_selected), nui.updated_at || null]
    ).catch(() => {});
  }
  for (const nfc of nextubeFollowed) {
    await pool.query(
      `INSERT INTO nextube_followed_channels (user_id, channel_id, channel_title, followed_at)
       VALUES ($1, $2, COALESCE($3, ''), COALESCE($4, NOW()))
       ON CONFLICT (user_id, channel_id) DO NOTHING`,
      [nfc.user_id, nfc.channel_id, nfc.channel_title || '', nfc.followed_at || null]
    ).catch(() => {});
  }
  for (const nvh of nextubeHistory) {
    await pool.query(
      `INSERT INTO nextube_history (id, user_id, video_id, watch_sec, completed, skipped, watched_at)
       VALUES ($1, $2, $3, COALESCE($4, 0), COALESCE($5, FALSE), COALESCE($6, FALSE), COALESCE($7, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [nvh.id, nvh.user_id, nvh.video_id, Number(nvh.watch_sec || 0), Boolean(nvh.completed), Boolean(nvh.skipped), nvh.watched_at || null]
    ).catch(() => {});
  }
  for (const nsv of nextubeSaved) {
    await pool.query(
      `INSERT INTO nextube_saved_videos (user_id, video_id, liked, not_interested, saved_at)
       VALUES ($1, $2, COALESCE($3, TRUE), COALESCE($4, FALSE), COALESCE($5, NOW()))
       ON CONFLICT (user_id, video_id) DO UPDATE SET liked = EXCLUDED.liked, not_interested = EXCLUDED.not_interested, saved_at = EXCLUDED.saved_at`,
      [nsv.user_id, nsv.video_id, nsv.liked !== false, Boolean(nsv.not_interested), nsv.saved_at || null]
    ).catch(() => {});
  }
  for (const nvp of nextubePreferences) {
    await pool.query(
      `INSERT INTO nextube_preferences (user_id, video_player_mode, updated_at)
       VALUES ($1, COALESCE($2, 'nextube'), COALESCE($3, NOW()))
       ON CONFLICT (user_id) DO UPDATE SET video_player_mode = EXCLUDED.video_player_mode, updated_at = EXCLUDED.updated_at
       WHERE EXCLUDED.updated_at >= nextube_preferences.updated_at`,
      [nvp.user_id, nvp.video_player_mode || 'nextube', nvp.updated_at || null]
    ).catch(() => {});
  }

  // 9. Messages (2-pass for reply_to_id) + Attachments + Reactions + Stories + Favourites + Scheduled + Activity
  let insertedMessages = 0;
  for (const m of messages) {
    const r = await pool.query(
      `INSERT INTO messages (id, sender_id, recipient_id, body, reply_to_id, client_message_id, is_edited, edited_at, is_deleted, deleted_at, created_at)
       VALUES ($1, $2, $3, $4, NULL, $5, COALESCE($6, FALSE), $7, COALESCE($8, FALSE), $9, $10)
       ON CONFLICT (id) DO NOTHING`,
      [
        m.id, m.sender_id, m.recipient_id, m.body, m.client_message_id || null,
        Boolean(m.is_edited), m.edited_at || null, Boolean(m.is_deleted), m.deleted_at || null, m.created_at
      ]
    ).catch(() => ({ rowCount: 0 }));
    insertedMessages += r.rowCount || 0;
  }
  for (const m of messages) {
    if (m.reply_to_id) {
      await pool.query(
        `UPDATE messages SET reply_to_id = $1
         WHERE id = $2 AND reply_to_id IS NULL AND EXISTS (SELECT 1 FROM messages p WHERE p.id = $1)`,
        [m.reply_to_id, m.id]
      ).catch(() => {});
    }
  }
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
  for (const rr of receipts) {
    await pool.query(
      `INSERT INTO message_read_receipts (message_id, user_id, delivered_at, read_at)
       VALUES ($1, $2, COALESCE($3, NOW()), $4)
       ON CONFLICT (message_id, user_id) DO UPDATE SET
         delivered_at = LEAST(message_read_receipts.delivered_at, EXCLUDED.delivered_at),
         read_at = COALESCE(message_read_receipts.read_at, EXCLUDED.read_at)`,
      [rr.message_id, rr.user_id, rr.delivered_at || null, rr.read_at || null]
    ).catch(() => {});
  }
  for (const fm of favouriteMessages) {
    await pool.query(
      `INSERT INTO favourite_messages (id, user_id, message_id, text, sender_label, created_at)
       VALUES ($1, $2, CASE WHEN EXISTS (SELECT 1 FROM messages WHERE id = $3) THEN $3 ELSE NULL END, $4, $5, COALESCE($6, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [fm.id, fm.user_id, fm.message_id || null, fm.text, fm.sender_label || null, fm.created_at || null]
    ).catch(() => {});
  }
  for (const sm of scheduledMessages) {
    await pool.query(
      `INSERT INTO scheduled_messages (id, sender_id, recipient_id, reply_to_id, body, scheduled_for, status, created_at, sent_at)
       VALUES ($1, $2, $3, CASE WHEN EXISTS (SELECT 1 FROM messages WHERE id = $4) THEN $4 ELSE NULL END, $5, $6, COALESCE($7, 'pending'), COALESCE($8, NOW()), $9)
       ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, sent_at = EXCLUDED.sent_at`,
      [sm.id, sm.sender_id, sm.recipient_id, sm.reply_to_id || null, sm.body, sm.scheduled_for, sm.status || 'pending', sm.created_at || null, sm.sent_at || null]
    ).catch(() => {});
  }

  let insertedStories = 0;
  for (const st of stories) {
    const imgBuf = st.image_base64 ? Buffer.from(st.image_base64, 'base64') : null;
    const r = await pool.query(
      `INSERT INTO user_statuses (id, user_id, status_type, text_content, bg_color, caption, mime_type, image_data, viewed_by_partner_at, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO NOTHING`,
      [st.id, st.user_id, st.status_type, st.text_content, st.bg_color, st.caption, st.mime_type, imgBuf, st.viewed_by_partner_at, st.created_at, st.expires_at]
    ).catch(() => ({ rowCount: 0 }));
    insertedStories += r.rowCount || 0;
  }

  for (const ev of activityEvents) {
    await pool.query(
      `INSERT INTO activity_events (id, user_id, device_id, event_type, item_id, item_title, category, metadata_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::jsonb, '{}'::jsonb), COALESCE($9, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [ev.id, ev.user_id, ev.device_id, ev.event_type, ev.item_id || null, ev.item_title || null, ev.category || null, JSON.stringify(ev.metadata_json || {}), ev.created_at || null]
    ).catch(() => {});
  }

  // Keep BIGSERIAL sequences synced after explicit-ID inserts
  for (const tbl of ['announcements', 'admin_notes', 'admin_chat_messages', 'soundboard_clips']) {
    await pool.query(
      `SELECT setval(pg_get_serial_sequence('${tbl}', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM ${tbl}), 1), 1))`
    ).catch(() => {});
  }

  return { insertedMessages, insertedAttachments, insertedStories };
}

secondaryPeerRouter.get('/export', verifyPeerSecret, async (req, res, next) => {
  try {
    const since = req.query.since ? new Date(String(req.query.since)) : new Date(0);
    const validSince = Number.isNaN(since.getTime()) ? new Date(0) : since;
    const sinceIso = validSince.toISOString();

    const [
      msgsRes, storiesRes, actRes, usersRes, settingsRes, pushRes,
      annRes, notesRes, adminChatRes, liveRes, gameRes, journalRes, ecoNotesRes, ecoVaultRes,
      callRes, favRes, schedRes, mplRes, mpiRes,
      ntPrefRes, ntPlRes, ntPliRes, ntLikeRes, ntHistRes,
      nuVidRes, nuIntRes, nuFolRes, nuHistRes, nuSavRes, nuPrefRes
    ] = await Promise.all([
      pool.query(
        `SELECT id, sender_id, recipient_id, body, reply_to_id, client_message_id,
                is_edited, edited_at, is_deleted, deleted_at, created_at
         FROM messages WHERE created_at > $1 ORDER BY created_at ASC LIMIT 500`,
        [sinceIso]
      ),
      pool.query(
        `SELECT id, user_id, status_type, text_content, bg_color, caption, mime_type,
                encode(image_data, 'base64') AS image_base64,
                viewed_by_partner_at, created_at, expires_at
         FROM user_statuses WHERE created_at > $1 ORDER BY created_at ASC LIMIT 100`,
        [sinceIso]
      ),
      pool.query(
        `SELECT id, user_id, device_id, event_type, item_id, item_title, category, metadata_json, created_at
         FROM activity_events WHERE created_at > $1 ORDER BY created_at ASC LIMIT 500`,
        [sinceIso]
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, username, email, display_name, avatar_url, password_hash, role, is_active,
                COALESCE(preferences, '{}'::jsonb) AS preferences, partner_id,
                COALESCE(nextcloud_allowed, FALSE) AS nextcloud_allowed,
                COALESCE(activity_allowed, FALSE) AS activity_allowed, created_at
         FROM users WHERE updated_at > $1`,
        [sinceIso]
      ).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, theme, share_online_status, share_read_receipts, share_typing_indicator, share_security_events, notify_new_login, notify_new_message, updated_at FROM user_settings WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, endpoint, p256dh, auth, disguised, notif_text, updated_at FROM push_subscriptions WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, title, body, priority, is_pinned, created_by, created_at, updated_at FROM announcements WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, title, content, category, status, is_pinned, source_user_id, source_username, source_message_id, created_by, created_at, updated_at FROM admin_notes WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, user_id, sender_id, sender_role, body, message_type, enquiry_category, enquiry_status, saved_to_note_id, created_at FROM admin_chat_messages WHERE created_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, mood_emoji, mood_label, floating_note, floating_expires_at, updated_at FROM user_live_status WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT game_key, state_json, updated_by, updated_at FROM couple_game_state WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, author_id, title, content, mood_tag, entry_date, created_at, updated_at FROM journal_entries WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, user_id, app_name, folder, title, content, tags, status, pinned, created_at, updated_at FROM eco_notes WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, user_id, category, label, username, url, ciphertext, iv, salt, created_at, updated_at FROM eco_vault_items WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, call_id, conversation_id, caller_id, callee_id, call_type, room_name, status, end_reason, started_at, answered_at, ended_at, duration_sec, relay_synced_at, created_at FROM call_logs WHERE created_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, user_id, message_id, text, sender_label, created_at FROM favourite_messages WHERE created_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, sender_id, recipient_id, reply_to_id, body, scheduled_for, status, created_at, sent_at FROM scheduled_messages WHERE created_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, created_by, name, created_at FROM music_playlists WHERE created_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, playlist_id, track_id, external_key, title, artist, album, cover_url, source_type, stream_url, youtube_video_id, added_by, created_at FROM music_playlist_items WHERE created_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, active_player, updated_at FROM nextune_preferences WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, user_id, name, description, cover_url, created_at FROM nextune_playlists WHERE created_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, playlist_id, video_id, title, artist, thumbnail_url, duration_text, added_at FROM nextune_playlist_items WHERE added_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, video_id, title, artist, thumbnail_url, duration_text, liked_at FROM nextune_liked_tracks WHERE liked_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, user_id, video_id, title, artist, thumbnail_url, duration_text, played_at FROM nextune_history WHERE played_at > $1 LIMIT 200`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT video_id, title, channel_id, channel_title, thumbnail_url, duration_text, duration_sec, is_short, topic, view_count, published_at, is_unavailable, cached_at FROM nextube_videos WHERE cached_at > $1 LIMIT 200`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, topic, score, explicit_selected, updated_at FROM nextube_user_interests WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, channel_id, channel_title, followed_at FROM nextube_followed_channels WHERE followed_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, user_id, video_id, watch_sec, completed, skipped, watched_at FROM nextube_history WHERE watched_at > $1 LIMIT 200`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, video_id, liked, not_interested, saved_at FROM nextube_saved_videos WHERE saved_at > $1`, [sinceIso]).catch(() => ({ rows: [] })),
      pool.query(`SELECT user_id, video_player_mode, updated_at FROM nextube_preferences WHERE updated_at > $1`, [sinceIso]).catch(() => ({ rows: [] }))
    ]);

    const msgIds = msgsRes.rows.map((m) => m.id);
    let attachments = [];
    let reactions = [];
    let receipts = [];
    if (msgIds.length > 0) {
      const [attRes, reactRes, recRes] = await Promise.all([
        pool.query(
          `SELECT id, message_id, attachment_type, mime_type, file_name, size_bytes, duration_seconds,
                  encode(data, 'base64') AS data_base64, created_at
           FROM message_attachments WHERE message_id = ANY($1::uuid[])`,
          [msgIds]
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT message_id, user_id, emoji, created_at
           FROM message_reactions WHERE message_id = ANY($1::uuid[])`,
          [msgIds]
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT message_id, user_id, delivered_at, read_at
           FROM message_read_receipts WHERE message_id = ANY($1::uuid[])`,
          [msgIds]
        ).catch(() => ({ rows: [] }))
      ]);
      attachments = attRes.rows;
      reactions = reactRes.rows;
      receipts = recRes.rows;
    }

    const size = await getLocalDbSizeMb();
    return res.status(200).json({
      ok: true,
      dbMb: size.mb,
      users: usersRes.rows,
      userSettings: settingsRes.rows,
      pushSubscriptions: pushRes.rows,
      announcements: annRes.rows,
      adminNotes: notesRes.rows,
      adminChatMessages: adminChatRes.rows,
      liveStatuses: liveRes.rows,
      gameStates: gameRes.rows,
      cloudFiles: (await pool.query(
        `SELECT id, owner_id, file_name, mime_type, category, size_bytes, storage_provider, storage_key, notes, created_at
         FROM cloud_files
         WHERE created_at > $1
         ORDER BY created_at DESC
         LIMIT 500`,
        [sinceIso]
      ).catch(() => ({ rows: [] }))).rows,
      journalEntries: journalRes.rows,
      ecoNotes: ecoNotesRes.rows,
      ecoVaultItems: ecoVaultRes.rows,
      callLogs: callRes.rows,
      favouriteMessages: favRes.rows,
      scheduledMessages: schedRes.rows,
      musicPlaylists: mplRes.rows,
      musicPlaylistItems: mpiRes.rows,
      nextunePreferences: ntPrefRes.rows,
      nextunePlaylists: ntPlRes.rows,
      nextunePlaylistItems: ntPliRes.rows,
      nextuneLikedTracks: ntLikeRes.rows,
      nextuneHistory: ntHistRes.rows,
      nextubeVideos: nuVidRes.rows,
      nextubeInterests: nuIntRes.rows,
      nextubeFollowed: nuFolRes.rows,
      nextubeHistory: nuHistRes.rows,
      nextubeSaved: nuSavRes.rows,
      nextubePreferences: nuPrefRes.rows,
      messages: msgsRes.rows,
      attachments,
      reactions,
      receipts,
      stories: storiesRes.rows,
      activityEvents: actRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

secondaryPeerRouter.post('/import', verifyPeerSecret, async (req, res, next) => {
  try {
    const stats = await importParityBundle(req.body || {});
    const size = await getLocalDbSizeMb();
    return res.status(200).json({ ok: true, ...stats, dbMb: size.mb });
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

let syncInFlight = false;
export async function runSecondarySyncAndTrim({ forcePrune = false, full = false } = {}) {
  if (syncInFlight) return { ok: true, skipped: true, statusText: 'Sync already in progress.' };
  syncInFlight = true;
  try {
  if (process.env.RENDER || process.env.IS_SECONDARY_SERVER) {
    return { ok: false, error: 'Sync must be triggered from the Primary (Fedora) server.' };
  }
  const cfg = await getConfig();
  const baseUrl = String(cfg.secondary_url || '').trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return { ok: false, error: 'Secondary server URL is not configured.' };
  }

  const secret = getPeerSecret(cfg.sync_secret);
  const sinceIso = full
    ? new Date(0).toISOString()
    : cfg.last_sync_at
      ? new Date(Math.max(0, new Date(cfg.last_sync_at).getTime() - 2 * 60 * 1000)).toISOString()
      : new Date(0).toISOString();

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
  const pullStats = await importParityBundle(expData);
  const importedMsgs = pullStats.insertedMessages || 0;
  const importedStories = pullStats.insertedStories || 0;

  let secondaryDbMb = typeof expData.dbMb === 'number' ? expData.dbMb : null;
  let prunedCount = 0;
  let pushedMsgs = 0;
  let pushedStories = 0;
  let pushError = '';
  const maxMb = Number(cfg.max_db_mb || 400);
  const safeCapMb = Math.max(50, maxMb - 15);

  // Push Fedora state, feature tables, active stories, and chat history (newest first) while under 400 MB cap
  if (secondaryDbMb === null || secondaryDbMb < safeCapMb) {
    try {
      const [
        usersRes, settingsRes, appCfgRes, pushRes,
        annRes, notesRes, adminChatRes, liveRes, gameRes, journalRes, ecoNotesRes, ecoVaultRes,
        callRes, favRes, schedRes, mplRes, mpiRes,
        ntPrefRes, ntPlRes, ntPliRes, ntLikeRes, ntHistRes,
        nuVidRes, nuIntRes, nuFolRes, nuHistRes, nuSavRes, nuPrefRes,
        activeStoriesRes
      ] = await Promise.all([
        pool.query(
          `SELECT id, username, email, display_name, avatar_url, password_hash, role, is_active,
                  COALESCE(preferences, '{}'::jsonb) AS preferences, partner_id,
                  COALESCE(nextcloud_allowed, FALSE) AS nextcloud_allowed,
                  COALESCE(activity_allowed, FALSE) AS activity_allowed, created_at
           FROM users`
        ),
        pool.query(`SELECT user_id, theme, share_online_status, share_read_receipts, share_typing_indicator, share_security_events, notify_new_login, notify_new_message, updated_at FROM user_settings`).catch(() => ({ rows: [] })),
        pool.query(`SELECT key, value, updated_at FROM nexus_app_config WHERE key = 'vapid_keys'`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, endpoint, p256dh, auth, disguised, notif_text, updated_at FROM push_subscriptions`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, title, body, priority, is_pinned, created_by, created_at, updated_at FROM announcements ORDER BY created_at DESC LIMIT 100`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, title, content, category, status, is_pinned, source_user_id, source_username, source_message_id, created_by, created_at, updated_at FROM admin_notes ORDER BY updated_at DESC LIMIT 200`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, user_id, sender_id, sender_role, body, message_type, enquiry_category, enquiry_status, saved_to_note_id, created_at FROM admin_chat_messages ORDER BY created_at DESC LIMIT 500`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, mood_emoji, mood_label, floating_note, floating_expires_at, updated_at FROM user_live_status`).catch(() => ({ rows: [] })),
        pool.query(`SELECT game_key, state_json, updated_by, updated_at FROM couple_game_state`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, author_id, title, content, mood_tag, entry_date, created_at, updated_at FROM journal_entries ORDER BY entry_date DESC LIMIT 200`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, user_id, app_name, folder, title, content, tags, status, pinned, created_at, updated_at FROM eco_notes ORDER BY updated_at DESC LIMIT 300`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, user_id, category, label, username, url, ciphertext, iv, salt, created_at, updated_at FROM eco_vault_items ORDER BY updated_at DESC LIMIT 300`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, call_id, conversation_id, caller_id, callee_id, call_type, room_name, status, end_reason, started_at, answered_at, ended_at, duration_sec, relay_synced_at, created_at FROM call_logs ORDER BY created_at DESC LIMIT 200`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, user_id, message_id, text, sender_label, created_at FROM favourite_messages ORDER BY created_at DESC LIMIT 300`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, sender_id, recipient_id, reply_to_id, body, scheduled_for, status, created_at, sent_at FROM scheduled_messages ORDER BY created_at DESC LIMIT 100`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, created_by, name, created_at FROM music_playlists`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, playlist_id, track_id, external_key, title, artist, album, cover_url, source_type, stream_url, youtube_video_id, added_by, created_at FROM music_playlist_items`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, active_player, updated_at FROM nextune_preferences`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, user_id, name, description, cover_url, created_at FROM nextune_playlists`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, playlist_id, video_id, title, artist, thumbnail_url, duration_text, added_at FROM nextune_playlist_items`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, video_id, title, artist, thumbnail_url, duration_text, liked_at FROM nextune_liked_tracks`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, user_id, video_id, title, artist, thumbnail_url, duration_text, played_at FROM nextune_history ORDER BY played_at DESC LIMIT 200`).catch(() => ({ rows: [] })),
        pool.query(`SELECT video_id, title, channel_id, channel_title, thumbnail_url, duration_text, duration_sec, is_short, topic, view_count, published_at, is_unavailable, cached_at FROM nextube_videos ORDER BY cached_at DESC LIMIT 200`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, topic, score, explicit_selected, updated_at FROM nextube_user_interests`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, channel_id, channel_title, followed_at FROM nextube_followed_channels`).catch(() => ({ rows: [] })),
        pool.query(`SELECT id, user_id, video_id, watch_sec, completed, skipped, watched_at FROM nextube_history ORDER BY watched_at DESC LIMIT 200`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, video_id, liked, not_interested, saved_at FROM nextube_saved_videos`).catch(() => ({ rows: [] })),
        pool.query(`SELECT user_id, video_player_mode, updated_at FROM nextube_preferences`).catch(() => ({ rows: [] })),
        (full
          ? pool.query(
              `SELECT id, user_id, status_type, text_content, bg_color, caption, mime_type,
                      encode(image_data, 'base64') AS image_base64,
                      viewed_by_partner_at, created_at, expires_at
               FROM user_statuses WHERE expires_at > NOW() ORDER BY created_at DESC LIMIT 50`
            )
          : pool.query(
              `SELECT id, user_id, status_type, text_content, bg_color, caption, mime_type,
                      encode(image_data, 'base64') AS image_base64,
                      viewed_by_partner_at, created_at, expires_at
               FROM user_statuses WHERE expires_at > NOW() AND created_at > $1 ORDER BY created_at DESC LIMIT 50`,
              [sinceIso]
            )
        ).catch(() => ({ rows: [] }))
      ]);

      // Sync core state, VAPID keys, push subscriptions, admin chat, announcements, and stories first
      const initResp = await fetch(`${baseUrl}/api/secondary/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-nexus-sync-secret': secret },
        body: JSON.stringify({
          users: usersRes.rows,
          userSettings: settingsRes.rows,
          appConfig: appCfgRes.rows,
          pushSubscriptions: pushRes.rows,
          announcements: annRes.rows,
          adminNotes: notesRes.rows,
          adminChatMessages: adminChatRes.rows,
          liveStatuses: liveRes.rows,
          gameStates: gameRes.rows,
          cloudFiles: (await pool.query(
            `SELECT id, owner_id, file_name, mime_type, category, size_bytes, storage_provider, storage_key, notes, created_at
             FROM cloud_files
             ORDER BY created_at DESC
             LIMIT 500`
          ).catch(() => ({ rows: [] }))).rows,
          journalEntries: journalRes.rows,
          ecoNotes: ecoNotesRes.rows,
          ecoVaultItems: ecoVaultRes.rows,
          callLogs: callRes.rows,
          favouriteMessages: favRes.rows,
          scheduledMessages: schedRes.rows,
          musicPlaylists: mplRes.rows,
          musicPlaylistItems: mpiRes.rows,
          nextunePreferences: ntPrefRes.rows,
          nextunePlaylists: ntPlRes.rows,
          nextunePlaylistItems: ntPliRes.rows,
          nextuneLikedTracks: ntLikeRes.rows,
          nextuneHistory: ntHistRes.rows,
          nextubeVideos: nuVidRes.rows,
          nextubeInterests: nuIntRes.rows,
          nextubeFollowed: nuFolRes.rows,
          nextubeHistory: nuHistRes.rows,
          nextubeSaved: nuSavRes.rows,
          nextubePreferences: nuPrefRes.rows,
          stories: activeStoriesRes.rows
        }),
        signal: AbortSignal.timeout(45000)
      });
      if (initResp.ok) {
        const initData = await initResp.json().catch(() => null);
        pushedStories += Number(initData?.insertedStories || 0);
        if (typeof initData?.dbMb === 'number') secondaryDbMb = initData.dbMb;
      }

      // Push soundboard clips & recent memories while under cap
      if (secondaryDbMb === null || secondaryDbMb < safeCapMb) {
        const [sbRes, memRes] = await Promise.all([
          (full
            ? pool.query(`SELECT id, user_id, name, emoji, mime_type, audio_base64, created_at FROM soundboard_clips ORDER BY created_at DESC LIMIT 40`)
            : pool.query(`SELECT id, user_id, name, emoji, mime_type, audio_base64, created_at FROM soundboard_clips WHERE created_at > $1 ORDER BY created_at DESC LIMIT 40`, [sinceIso])
          ).catch(() => ({ rows: [] })),
          (full
            ? pool.query(`SELECT id, created_by, title, caption, memory_date, mime_type, encode(image_data, 'base64') AS image_base64, created_at FROM memories ORDER BY memory_date DESC, created_at DESC LIMIT 40`)
            : pool.query(`SELECT id, created_by, title, caption, memory_date, mime_type, encode(image_data, 'base64') AS image_base64, created_at FROM memories WHERE created_at > $1 ORDER BY memory_date DESC, created_at DESC LIMIT 40`, [sinceIso])
          ).catch(() => ({ rows: [] }))
        ]);
        if (sbRes.rows.length > 0 || memRes.rows.length > 0) {
          const mediaMetaResp = await fetch(`${baseUrl}/api/secondary/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-nexus-sync-secret': secret },
            body: JSON.stringify({ soundboardClips: sbRes.rows, memories: memRes.rows }),
            signal: AbortSignal.timeout(45000)
          });
          if (mediaMetaResp.ok) {
            const mmData = await mediaMetaResp.json().catch(() => null);
            if (typeof mmData?.dbMb === 'number') secondaryDbMb = mmData.dbMb;
          }
        }
      }

      // Batch push messages + photos/voice notes/attachments + reactions (newest first) until all synced or Secondary hits safeCapMb
      let offset = 0;
      const BATCH = 20;
      while (secondaryDbMb === null || secondaryDbMb < safeCapMb) {
        const msgBatch = full
          ? await pool.query(
              `SELECT id, sender_id, recipient_id, body, reply_to_id, client_message_id,
                      is_edited, edited_at, is_deleted, deleted_at, created_at
               FROM messages
               ORDER BY created_at DESC
               LIMIT $1 OFFSET $2`,
              [BATCH, offset]
            )
          : await pool.query(
              `SELECT id, sender_id, recipient_id, body, reply_to_id, client_message_id,
                      is_edited, edited_at, is_deleted, deleted_at, created_at
               FROM messages
               WHERE created_at > $3
               ORDER BY created_at DESC
               LIMIT $1 OFFSET $2`,
              [BATCH, offset, sinceIso]
            );
        if (msgBatch.rows.length === 0) break;

        const batchIds = msgBatch.rows.map((r) => r.id);
        const [attBatch, reactBatch, recBatch] = await Promise.all([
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
          ).catch(() => ({ rows: [] })),
          pool.query(
            `SELECT message_id, user_id, delivered_at, read_at
             FROM message_read_receipts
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
            reactions: reactBatch.rows,
            receipts: recBatch.rows
          }),
          signal: AbortSignal.timeout(45000)
        });
        if (!impResp.ok) {
          const et = await impResp.text().catch(() => '');
          pushError = `Push HTTP ${impResp.status}: ${et.slice(0, 80)}`;
          console.error('[secondary-sync]', pushError);
          break;
        }
        const impData = await impResp.json().catch(() => null);
        pushedMsgs += Number(impData?.insertedMessages || 0);
        if (typeof impData?.dbMb === 'number') secondaryDbMb = impData.dbMb;
        if (!full) break;
        offset += BATCH;
        if (msgBatch.rows.length < BATCH) break;
      }
    } catch (err) {
      pushError = `Push failed: ${err?.message || 'unknown error'}`;
      console.error('[secondary-sync]', pushError);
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

  const statusText = `Pulled +${importedMsgs} / Pushed +${pushedMsgs} msgs, +${importedStories} stories${prunedCount ? ` · trimmed ${prunedCount}` : ''}${pushError ? ` · ERR: ${pushError}` : ''}`;
  await pool.query(
    `UPDATE secondary_server_config
     SET last_sync_at = NOW(), last_sync_status = $1, last_secondary_db_mb = COALESCE($2, last_secondary_db_mb), updated_at = NOW()
     WHERE id = 1`,
    [statusText, secondaryDbMb]
  );

  return { ok: true, importedMsgs, pushedMsgs, importedStories, prunedCount, secondaryDbMb, pushError: pushError || null, statusText };
  } finally {
    syncInFlight = false;
  }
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
    try {
      const io = req.app?.get?.('io');
      if (io) {
        io.emit('server:routing_updated', { secondaryUrl, routingMode });
      }
    } catch {}
    return res.status(200).json({ ok: true, secondaryUrl, routingMode });
  } catch (err) {
    return next(err);
  }
});

secondaryAdminRouter.post('/sync-now', async (req, res, next) => {
  try {
    const forcePrune = Boolean(req.body?.forcePrune);
    const result = await runSecondarySyncAndTrim({ forcePrune, full: req.body?.full !== false });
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

// ---------- Background Auto-Sync (2 min) + 10-Minute Keep-Alive Loop ----------
let workerStarted = false;
export function startSecondaryKeepAliveWorker() {
  if (workerStarted) return;
  if (process.env.RENDER || process.env.IS_SECONDARY_SERVER) return;
  workerStarted = true;

  const SYNC_INTERVAL_MS = 7 * 60 * 1000; // 7-min auto-sync
  const FOUR_MIN_MS = 4 * 60 * 1000; // Well under Render's 15-min idle spin-down

  async function sendKeepAlivePing(reason = 'interval') {
    try {
      const cfg = await getConfig();
      if (!cfg?.secondary_url || !cfg.keep_alive_enabled) return;
      await probeSecondaryHealth(cfg, { light: true });
    } catch (err) {
      console.warn(`[SecondaryKeepAlive] ${reason} ping failed:`, err?.message || err);
      // One fast retry after 15s so a single network blip never lets Render sleep
      setTimeout(async () => {
        try {
          const cfg2 = await getConfig();
          if (!cfg2?.secondary_url || !cfg2.keep_alive_enabled) return;
          await probeSecondaryHealth(cfg2, { light: true });
        } catch {}
      }, 15_000);
    }
  }

  // 1. Immediately wake Secondary & sync when Fedora boots/restarts
  setTimeout(async () => {
    await sendKeepAlivePing('startup');
    try {
      const cfg = await getConfig();
      if (cfg?.secondary_url && cfg.sync_secret) {
        await runSecondarySyncAndTrim({ forcePrune: false, full: false });
      }
    } catch {
      // Non-fatal on startup
    }
  }, 8000);

  // 2. Fast bidirectional incremental auto-sync every 2 minutes so both servers stay unified
  setInterval(async () => {
    try {
      const cfg = await getConfig();
      if (!cfg?.secondary_url || !cfg.sync_secret) return;
      await runSecondarySyncAndTrim({ forcePrune: false, full: false });
    } catch {
      // Ignore transient background errors
    }
  }, SYNC_INTERVAL_MS);

  // 3. Keep-alive ping removed (handled by external cron bot to save Render bandwidth)
}
